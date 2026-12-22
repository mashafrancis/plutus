/**
 * Reads an M-PESA statement PDF in the browser. pdfjs-dist is loaded only
 * when a PDF is chosen, and the password stays on this device.
 */
import { reconstructLines, type TextRun } from "./lines"
import { statementTextToRows, type StatementResult } from "./statement"

export type PdfReadResult =
	| { readonly _tag: "NeedsPassword" }
	| { readonly _tag: "WrongPassword" }
	| { readonly _tag: "Failed"; readonly message: string }
	| { readonly _tag: "Parsed"; readonly result: StatementResult }

interface PdfTextItem {
	readonly str: string
	readonly transform: ReadonlyArray<number>
	readonly width: number
}

const isTextItem = (item: unknown): item is PdfTextItem =>
	typeof item === "object" && item !== null && "str" in item && typeof item.str === "string"

const toRun = (item: PdfTextItem): TextRun => {
	const x = item.transform[4] ?? 0
	const y = item.transform[5] ?? 0
	const fontSize = Math.abs(item.transform[3] ?? 0) || Math.abs(item.transform[0] ?? 0) || 8
	const length = Math.max(item.str.length, 1)
	return {
		str: item.str,
		x,
		y,
		width: item.width,
		charWidth: item.width > 0 ? item.width / length : fontSize * 0.5,
	}
}

let workerConfigured = false

/** Extracts layout text from every page. Pages are separated by a form feed. */
export const readPdfText = async (
	bytes: Uint8Array,
	password?: string,
): Promise<{ readonly _tag: "Text"; readonly text: string } | Exclude<PdfReadResult, { _tag: "Parsed" }>> => {
	const pdfjs = await import("pdfjs-dist")
	if (!workerConfigured) {
		const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
		pdfjs.GlobalWorkerOptions.workerSrc = worker.default
		workerConfigured = true
	}

	const task = pdfjs.getDocument({
		// pdfjs takes ownership of the buffer, so hand it a copy the caller can reuse on retry.
		data: bytes.slice(),
		password: password ?? "",
		useSystemFonts: true,
	})

	let passwordState: "NeedsPassword" | "WrongPassword" | null = null
	const passwordNeeded = new Promise<null>((resolve) => {
		task.onPassword = (_update: unknown, reason: number) => {
			passwordState =
				reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? "WrongPassword" : "NeedsPassword"
			resolve(null)
		}
	})

	try {
		// The loading task rejects when it is destroyed after asking for a password.
		task.promise.catch(() => undefined)
		const document = await Promise.race([task.promise, passwordNeeded])
		if (!document) {
			return { _tag: passwordState ?? "NeedsPassword" }
		}
		const pages: string[] = []
		for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
			const page = await document.getPage(pageNumber)
			const content = await page.getTextContent()
			const runs = content.items.filter((item): item is typeof item & PdfTextItem => isTextItem(item)).map(toRun)
			pages.push(reconstructLines(runs))
			page.cleanup()
		}
		return { _tag: "Text", text: pages.join("\f") }
	} catch (error) {
		if (error instanceof pdfjs.PasswordException) {
			return {
				_tag: error.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? "WrongPassword" : "NeedsPassword",
			}
		}
		if (error instanceof pdfjs.InvalidPDFException) {
			return { _tag: "Failed", message: "This file is not a readable PDF." }
		}
		return {
			_tag: "Failed",
			message: error instanceof Error && error.message ? error.message : "The PDF could not be read.",
		}
	} finally {
		void task.destroy()
	}
}

export const readStatementPdf = async (bytes: Uint8Array, password?: string): Promise<PdfReadResult> => {
	const extracted = await readPdfText(bytes, password)
	if (extracted._tag !== "Text") return extracted
	return { _tag: "Parsed", result: statementTextToRows(extracted.text) }
}
