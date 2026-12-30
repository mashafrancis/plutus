import type { Html } from "effect/ui/html";
import { Drawing } from "../kit/isometric";
import { LinkButton } from "../kit/primitives/Button";
import { href } from "../route";

export const ServerErrorPage = <M>(h: Html.H<M>, options: { readonly signedIn: boolean }) =>
  h.div
    .class("flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-4 p-8 text-center")
    .children(
      Drawing(h, {
        name: "fraud-alert",
        animated: true,
        className: "w-28",
        title: "Something went wrong",
      }),
      h.h1.class("text-page").children("Something went wrong"),
      h.p
        .class("text-muted-foreground text-sm")
        .children("Plutus could not finish this request. Try again in a moment."),
      LinkButton(h, { href: options.signedIn ? href.dashboard : href.home, variant: "outline" }, [
        options.signedIn ? "Go to dashboard" : "Go home",
      ]),
    );
