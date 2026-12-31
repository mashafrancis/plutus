import { Effect, Queue, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import {
  accounts,
  categories,
  dashboard,
  transactions,
  user,
  quickAdd,
  type QuickAddTemplate,
  type Account,
  type Category,
  type DashboardCharts,
  type DashboardSummary,
  type RecentTransaction,
  type Transaction,
  type UserSettings,
} from "../data/client";
import { cn } from "../kit/cn";
import { formatCurrency, formatDate, formatPercent, signPrefix, todayInput } from "../kit/format";
import { Icon } from "../kit/Icon";
import { CategoryGlyph } from "../kit/category-icon";
import { Logo } from "../kit/Logo";
import { BarChart, Bar } from "../kit/charts/BarChart";
import { ChartTooltip } from "../kit/charts/ChartTooltip";
import { Grid } from "../kit/charts/Grid";
import { PieChart, PieCenter, PieSlice } from "../kit/charts/PieChart";
import { BarXAxis, YAxis } from "../kit/charts/axes";
import { Button } from "../kit/primitives/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../kit/primitives/Card";
import { Skeleton } from "../kit/primitives/Skeleton";
import { NativeSelect } from "../kit/primitives/Controls";
import { DialogView } from "../kit/primitives/Dialog";
import { Alert, Page } from "../kit/primitives/EmptyState";
import { Drawing, drawingReadySubscription } from "../kit/lazy-drawing";
import { Field, Input, Label } from "../kit/primitives/Input";
import { href } from "../route";
import {
  accountTypeIcon,
  currencies,
  ErrorState,
  PageSkeleton,
  StatCard,
  TransactionIcon,
  transactionBgClass,
  transactionTextClass,
} from "../kit/composites/shared";
import {
  attempt,
  errorMessage,
  failed,
  loaded,
  loading,
  numberFrom,
  valueOf,
  type Loaded,
} from "./data";
import { DATA_CHANGED_EVENT, showToast } from "../data/optimistic";
import { awaitCacheRevalidation, cacheGeneration, invalidateQueries } from "../data/query-cache";
import { PAGE_READY_EVENT } from "./data";

interface DashboardData {
  readonly summary: DashboardSummary;
  readonly charts: DashboardCharts;
  readonly recent: ReadonlyArray<RecentTransaction>;
  readonly accounts: ReadonlyArray<Account>;
  readonly categories: ReadonlyArray<Category>;
  readonly transactions: ReadonlyArray<Transaction>;
  readonly settings: UserSettings;
  readonly templates: ReadonlyArray<QuickAddTemplate>;
}

type Form = Readonly<Record<string, string>>;

const steps = ["Welcome", "Accounts", "Categories", "Transactions", "Complete"] as const;

const Model = Schema.Struct({
  data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
  parts: Schema.Unknown,
  onboardingOpen: Schema.Boolean,
  onboardingDismissed: Schema.Boolean,
  step: Schema.Number,
  form: Schema.Record(Schema.String, Schema.String),
  pending: Schema.Boolean,
  formError: Schema.NullOr(Schema.String),
  quickAddNotice: Schema.NullOr(Schema.String),
  drawingEpoch: Schema.Number,
});
type Model = typeof Model.Type;

const Message = UiSchema.TaggedEnum({
  Loaded: { result: Schema.Unknown },
  Part: { key: Schema.String, value: Schema.Unknown },
  Retry: {},
  NextStep: {},
  PreviousStep: {},
  GoToStep: { step: Schema.Number },
  SkipOnboarding: {},
  CloseOnboarding: {},
  FieldChanged: { name: Schema.String, value: Schema.String },
  AddAccount: {},
  AddCategory: {},
  AddTransaction: {},
  RemoveAccount: { id: Schema.String },
  StepSaved: {},
  StepFailed: { error: Schema.String },
  OnboardingStored: {},
  LogQuickAdd: { id: Schema.String },
  QuickAddLogged: { message: Schema.String },
  QuickAddLogFailed: { error: Schema.String },
  DrawingReady: {},
});
type Message = typeof Message.Type;

const loadData = async (): Promise<DashboardData> => {
  const guessedDays = 30;
  const [
    settingsResult,
    summaryGuess,
    chartsGuess,
    recentResult,
    accountResult,
    categoryResult,
    transactionResult,
    templateResult,
  ] = await Promise.all([
    user.settings(),
    dashboard.summary(guessedDays),
    dashboard.charts(guessedDays),
    dashboard.recentTransactions(10),
    accounts.list(),
    categories.list(),
    transactions.list({ limit: 500 }),
    quickAdd.list().catch(() => ({ templates: [] as QuickAddTemplate[] })),
  ]);
  const days = settingsResult.settings.dashboardDateRange || 30;
  const [summaryResult, chartsResult] =
    days === guessedDays
      ? [summaryGuess, chartsGuess]
      : await Promise.all([dashboard.summary(days), dashboard.charts(days)]);
  return {
    summary: summaryResult.summary,
    charts: chartsResult.charts,
    recent: recentResult.transactions,
    accounts: accountResult.accounts,
    categories: categoryResult.categories,
    transactions: transactionResult.transactions,
    settings: settingsResult.settings,
    templates: templateResult.templates,
  };
};

const dashboardStream = (): Stream.Stream<Message> =>
  Stream.callback<Message>((queue) =>
    Effect.gen(function* () {
      const offer = (key: string, value: unknown) => {
        Queue.offerUnsafe(queue, Message.Part({ key, value }));
      };
      const loadParts = async (announce: boolean) => {
        const guessedDays = 30;
        const settingsTask = user.settings().then((result) => {
          offer("settings", result.settings);
          return result.settings;
        });
        const summaryTask = dashboard.summary(guessedDays).then((result) => {
          offer("summary", result.summary);
          return result.summary;
        });
        const chartsTask = dashboard.charts(guessedDays).then((result) => {
          offer("charts", result.charts);
          return result.charts;
        });
        const recentTask = dashboard.recentTransactions(10).then((result) => {
          offer("recent", result.transactions);
          return result.transactions;
        });
        const accountsTask = accounts.list().then((result) => {
          offer("accounts", result.accounts);
          return result.accounts;
        });
        const categoriesTask = categories.list().then((result) => {
          offer("categories", result.categories);
          return result.categories;
        });
        const transactionsTask = transactions.list({ limit: 500 }).then((result) => {
          offer("transactions", result.transactions);
          return result.transactions;
        });
        const templatesTask = quickAdd
          .list()
          .catch(() => ({ templates: [] as QuickAddTemplate[] }))
          .then((result) => {
            offer("templates", result.templates);
            return result.templates;
          });
        const settings = await settingsTask;
        if (announce && typeof window !== "undefined") {
          window.dispatchEvent(new Event(PAGE_READY_EVENT));
        }
        const days = settings.dashboardDateRange || 30;
        const [summaryGuess, chartsGuess, recent, accountRows, categoryRows, transactionRows, templates] =
          await Promise.all([
            summaryTask,
            chartsTask,
            recentTask,
            accountsTask,
            categoriesTask,
            transactionsTask,
            templatesTask,
          ]);
        const [summary, charts] =
          days === guessedDays
            ? [summaryGuess, chartsGuess]
            : await Promise.all([
                dashboard.summary(days).then((result) => {
                  offer("summary", result.summary);
                  return result.summary;
                }),
                dashboard.charts(days).then((result) => {
                  offer("charts", result.charts);
                  return result.charts;
                }),
              ]);
        Queue.offerUnsafe(
          queue,
          Message.Loaded({
            result: loaded({
              summary,
              charts,
              recent,
              accounts: accountRows,
              categories: categoryRows,
              transactions: transactionRows,
              settings,
              templates,
            }),
          }),
        );
      };
      const reload = async () => {
        try {
          await loadParts(false);
        } catch (error) {
          Queue.offerUnsafe(queue, Message.Loaded({ result: failed<DashboardData>(errorMessage(error)) }));
        }
      };
      const refresh = async () => {
        invalidateQueries();
        await reload();
      };
      const generation = cacheGeneration();
      try {
        yield* Effect.promise(() => loadParts(true));
      } catch (error) {
        if (typeof window !== "undefined") window.dispatchEvent(new Event(PAGE_READY_EVENT));
        Queue.offerUnsafe(queue, Message.Loaded({ result: failed<DashboardData>(errorMessage(error)) }));
      }
      if (cacheGeneration() !== generation) {
        yield* Effect.promise(() => awaitCacheRevalidation());
        yield* Effect.promise(() => reload());
      }
      const onDataChanged = () => {
        void refresh();
      };
      window.addEventListener(DATA_CHANGED_EVENT, onDataChanged);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          window.removeEventListener(DATA_CHANGED_EVENT, onDataChanged);
        }),
      );
      const electric = yield* Effect.promise(() => import("../data/electric").catch(() => null));
      if (!electric?.isElectricAvailable()) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stops = (
        [
          "accounts",
          "transactions",
          "categories",
          "subscriptions",
          "investments",
          "goals",
          "user_settings",
          "quick_add_templates",
        ] as const
      ).map((table) =>
        electric.startShapeSync(table, () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            void refresh();
          }, 150);
        }),
      );
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          if (timer) clearTimeout(timer);
          for (const stop of stops) stop();
        }),
      );
    }),
  );

const LogQuickAdd = Command.make(
  "DashboardLogQuickAdd",
  { args: { id: Schema.String, name: Schema.String } },
  ({ id, name }) =>
    Effect.promise(async () => {
      try {
        await quickAdd.log(id);
        return Message.QuickAddLogged({ message: `Logged ${name}` });
      } catch (error) {
        return Message.QuickAddLogFailed({ error: errorMessage(error) });
      }
    }),
);

const Load = Command.make("LoadDashboard", {}, () =>
  attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
);

const StoreStep = Command.make(
  "StoreOnboarding",
  { args: { step: Schema.Number, completed: Schema.Boolean } },
  ({ step, completed }) =>
    Effect.promise(async () => {
      try {
        await user.updateSettings({ onboardingStep: step, onboardingCompleted: completed });
      } catch {
        // Progress is kept locally when saving fails.
      }
      return Message.OnboardingStored();
    }),
);

const AddAccount = Command.make(
  "OnboardingAddAccount",
  { args: { form: Schema.Record(Schema.String, Schema.String) } },
  ({ form }) =>
    Effect.promise(async () => {
      try {
        const type =
          (["checking", "savings", "credit", "cash", "investment"] as const).find(
            (value) => value === form.accountType,
          ) ?? "checking";
        await accounts.create({
          name: (form.accountName ?? "").trim(),
          type,
          currency: form.accountCurrency ?? "KES",
          balance: numberFrom(form.accountBalance ?? "0"),
        });
        return Message.StepSaved();
      } catch (error) {
        return Message.StepFailed({ error: errorMessage(error) });
      }
    }),
);

const AddCategory = Command.make(
  "OnboardingAddCategory",
  { args: { form: Schema.Record(Schema.String, Schema.String) } },
  ({ form }) =>
    Effect.promise(async () => {
      try {
        await categories.create({
          name: (form.categoryName ?? "").trim(),
          type: form.categoryType === "income" ? "income" : "expense",
          icon: "tag",
          color: "#3b82f6",
        });
        return Message.StepSaved();
      } catch (error) {
        return Message.StepFailed({ error: errorMessage(error) });
      }
    }),
);

const AddTransaction = Command.make(
  "OnboardingAddTransaction",
  { args: { form: Schema.Record(Schema.String, Schema.String), currency: Schema.String } },
  ({ form, currency }) =>
    Effect.promise(async () => {
      try {
        const amount = numberFrom(form.transactionAmount ?? "");
        await transactions.create({
          accountId: form.transactionAccount ?? "",
          categoryId: form.transactionCategory ?? "",
          type: form.transactionType === "income" ? "income" : "expense",
          amount,
          currency,
          convertedAmount: amount,
          description: (form.transactionDescription ?? "").trim(),
          date: new Date(form.transactionDate ?? todayInput()).toISOString(),
        });
        return Message.StepSaved();
      } catch (error) {
        return Message.StepFailed({ error: errorMessage(error) });
      }
    }),
);

const RemoveAccount = Command.make(
  "OnboardingRemoveAccount",
  { args: { id: Schema.String } },
  ({ id }) =>
    Effect.promise(async () => {
      try {
        await accounts.delete(id);
        return Message.StepSaved();
      } catch (error) {
        return Message.StepFailed({ error: errorMessage(error) });
      }
    }),
);

const initialForm = (): Form => ({
  accountName: "",
  accountType: "checking",
  accountCurrency: "KES",
  accountBalance: "",
  categoryName: "",
  categoryType: "expense",
  transactionAccount: "",
  transactionCategory: "",
  transactionType: "expense",
  transactionAmount: "",
  transactionDescription: "",
  transactionDate: todayInput(),
});

const safeColor = (color: string): string | undefined =>
  /^#[0-9a-f]{3,8}$/i.test(color) || /^(rgb|hsl|oklch)\(/i.test(color) ? color : undefined;

export const DashboardPage = Html.component({
  name: "DashboardPage",
  model: Model,
  message: Message,
}).make({
  init: () => ({
    data: loading<DashboardData>(),
    parts: {
      summary: null,
      charts: null,
      recent: null,
      accounts: null,
      categories: null,
      transactions: null,
      settings: null,
      templates: null,
    },
    onboardingOpen: false,
    onboardingDismissed: false,
    step: 0,
    form: initialForm(),
    pending: false,
    formError: null,
    quickAddNotice: null,
    drawingEpoch: 0,
  }),
  update: {
    LogQuickAdd: ($, { id }) => {
      if ($.model.pending) return $.model;
      const template = valueOf($.model.data as Loaded<DashboardData>)?.templates.find((item) => item.id === id);
      if (!template) return $.model;
      return $.evolve({ pending: true, quickAddNotice: `Logged ${template.name}` }).run(
        LogQuickAdd.make({ id, name: template.name }),
      );
    },
    QuickAddLogged: ($, { message }) => $.evolve({ pending: false, quickAddNotice: message }),
    QuickAddLogFailed: ($, { error }) => {
      showToast(error);
      return $.evolve({ pending: false, quickAddNotice: null });
    },
    DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
    Part: ($, { key, value }) =>
      $.evolve({
        parts: { ...($.model.parts as Record<string, unknown>), [key]: value },
      }),
    Loaded: ($, { result }) => {
      const data = valueOf(result as Loaded<DashboardData>);
      const show =
        data !== null &&
        !data.settings.onboardingCompleted &&
        !$.model.onboardingDismissed &&
        !$.model.onboardingOpen &&
        !valueOf($.model.data as Loaded<DashboardData>);
      return $.evolve({
        data: result as Loaded<DashboardData>,
        onboardingOpen: show ? true : $.model.onboardingOpen,
        step:
          show && data
            ? Math.min(Math.max(data.settings.onboardingStep, 0), steps.length - 1)
            : $.model.step,
      });
    },
    Retry: ($) =>
      $.evolve({
        data: loading<DashboardData>(),
        parts: {
          summary: null,
          charts: null,
          recent: null,
          accounts: null,
          categories: null,
          transactions: null,
          settings: null,
          templates: null,
        },
      }).run(Load.make()),
    NextStep: ($) => {
      const next = $.model.step + 1;
      if (next >= steps.length) {
        return $.evolve({ onboardingOpen: false, onboardingDismissed: true }).run(
          StoreStep.make({ step: steps.length, completed: true }),
        );
      }
      return $.evolve({ step: next, formError: null }).run(
        StoreStep.make({ step: next, completed: false }),
      );
    },
    PreviousStep: ($) => {
      const previous = Math.max(0, $.model.step - 1);
      return $.evolve({ step: previous, formError: null }).run(
        StoreStep.make({ step: previous, completed: false }),
      );
    },
    GoToStep: ($, { step }) =>
      step < $.model.step
        ? $.evolve({ step }).run(StoreStep.make({ step, completed: false }))
        : $.model,
    SkipOnboarding: ($) =>
      $.evolve({ onboardingOpen: false, onboardingDismissed: true }).run(
        StoreStep.make({ step: steps.length, completed: true }),
      ),
    CloseOnboarding: ($) =>
      $.evolve({ onboardingOpen: false, onboardingDismissed: true }).run(
        StoreStep.make({ step: $.model.step, completed: false }),
      ),
    FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
    AddAccount: ($) => {
      if (!($.model.form.accountName ?? "").trim())
        return $.evolve({ formError: "Account name is required" });
      return $.evolve({ pending: true, formError: null }).run(
        AddAccount.make({ form: $.model.form }),
      );
    },
    AddCategory: ($) => {
      if (!($.model.form.categoryName ?? "").trim())
        return $.evolve({ formError: "Category name is required" });
      return $.evolve({ pending: true, formError: null }).run(
        AddCategory.make({ form: $.model.form }),
      );
    },
    AddTransaction: ($) => {
      const form = $.model.form;
      if (!form.transactionAccount || !form.transactionCategory) {
        return $.evolve({ formError: "Select an account and a category" });
      }
      if (!(numberFrom(form.transactionAmount ?? "") > 0)) {
        return $.evolve({ formError: "Enter an amount greater than zero" });
      }
      if (!(form.transactionDescription ?? "").trim()) {
        return $.evolve({ formError: "Description is required" });
      }
      const currency =
        valueOf($.model.data as Loaded<DashboardData>)?.accounts.find(
          (account) => account.id === form.transactionAccount,
        )?.currency ?? "KES";
      return $.evolve({ pending: true, formError: null }).run(
        AddTransaction.make({ form, currency }),
      );
    },
    RemoveAccount: ($, { id }) => $.evolve({ pending: true }).run(RemoveAccount.make({ id })),
    StepSaved: ($) =>
      $.evolve({
        pending: false,
        form: {
          ...$.model.form,
          accountName: "",
          accountBalance: "",
          categoryName: "",
          transactionAmount: "",
          transactionDescription: "",
        },
      }).run(Load.make()),
    StepFailed: ($, { error }) => $.evolve({ pending: false, formError: error }),
    OnboardingStored: ($) => $.model,
  },
  subscriptions: () => [
    drawingReadySubscription(Message.DrawingReady()),
    Subscription.make("dashboard-data", dashboardStream()),
  ],
  view: (h, model) => {
    const loadedData = valueOf(model.data as Loaded<DashboardData>);
    const parts = model.parts as {
      summary: DashboardSummary | null;
      charts: DashboardCharts | null;
      recent: ReadonlyArray<RecentTransaction> | null;
      accounts: ReadonlyArray<Account> | null;
      categories: ReadonlyArray<Category> | null;
      transactions: ReadonlyArray<Transaction> | null;
      settings: UserSettings | null;
      templates: ReadonlyArray<QuickAddTemplate> | null;
    };
    if (!loadedData && !parts.settings) {
      if (AsyncResult.isFailure(model.data)) {
        return ErrorState(h, {
          message: "We couldn't load your dashboard.",
          onRetry: Message.Retry(),
        });
      }
      return h.div.class("contents").children(PageSkeleton(h, { page: "dashboard" }));
    }

    const settings = loadedData?.settings ?? parts.settings;
    const summary = loadedData?.summary ?? parts.summary;
    const charts = loadedData?.charts ?? parts.charts;
    const recent = loadedData?.recent ?? parts.recent ?? [];
    const accountRows = loadedData?.accounts ?? parts.accounts ?? [];
    const categoryRows = loadedData?.categories ?? parts.categories ?? [];
    const transactionRows = loadedData?.transactions ?? parts.transactions ?? [];
    const templates = loadedData?.templates ?? parts.templates ?? [];
    if (!settings) {
      return h.div.class("contents").children(PageSkeleton(h, { page: "dashboard" }));
    }
    const data: DashboardData = {
      summary: summary ?? {
        netWorth: 0,
        netWorthChange: 0,
        netWorthChangePercent: 0,
        totalIncome: 0,
        totalExpenses: 0,
        incomeChangePercent: null,
        expenseChangePercent: null,
        totalSavings: 0,
        totalInvestments: 0,
        upcomingSubscriptions: 0,
        activeGoals: 0,
        accountsCount: 0,
        goalsProgress: 0,
        investmentGainLoss: 0,
        investmentGainLossPercent: 0,
      },
      charts: charts ?? { spendingByCategory: [], upcomingRenewals: [], cashflow: [], portfolioHistory: [] },
      recent,
      accounts: accountRows,
      categories: categoryRows,
      transactions: transactionRows,
      settings,
      templates,
    };
    const currency = settings.baseCurrency;
    const days = settings.dashboardDateRange || 30;
    const netChange = data.summary.totalIncome - data.summary.totalExpenses;
    const priorPeriodCaption = (percent: number | null | undefined, range: number) =>
      percent === null || percent === undefined
        ? undefined
        : `${percent >= 0 ? "+" : ""}${percent.toFixed(1)}% vs previous ${range} days`;
    const summaryReady = summary !== null;
    const chartsReady = charts !== null;
    const recentReady = loadedData !== null || parts.recent !== null;
    const accountsReady = loadedData !== null || parts.accounts !== null;
    const templatesReady =
      (loadedData !== null || parts.templates !== null) && (loadedData !== null || parts.categories !== null);
    const spending = data.charts.spendingByCategory;
    const spendingTotal = spending.reduce((sum, item) => sum + item.amount, 0);

    const onboardingContent = () => {
      if (model.step === 0) {
        return h.div
          .class("flex flex-col items-center justify-center gap-6 py-8 text-center")
          .children(
            Logo(h, { className: "h-16", label: "Plutus" }),
            h.div
              .class("flex flex-col gap-2")
              .children(
                h.h2.class("text-page").children("Set up Plutus"),
              ),
            h.div.class("grid w-full max-w-md gap-3 pt-4 text-left").children(
              ["Set up your accounts", "Customize categories", "Add transactions"].map((title, index) =>
                h.div
                  .key(title)
                  .class("flex items-center gap-3")
                  .children(
                    h.div
                      .class(
                        "flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-primary text-sm",
                      )
                      .children(String(index + 1)),
                    h.p.class("text-sm").children(title),
                  ),
              ),
            ),
            h.div.class("mt-6 flex w-full flex-col items-center gap-4").children(
              Button(h, { size: "lg", className: "w-full max-w-md" }, ["Get Started"]).on(
                "click",
                Message.NextStep(),
              ),
              h.button
                .attrs({
                  type: "button",
                  class:
                    "inline-flex min-h-11 items-center text-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                })
                .on("click", Message.SkipOnboarding())
                .children("Skip for now"),
            ),
          );
      }
      if (model.step === 1) {
        return h.div.class("flex flex-col gap-6").children(
          h.div.children(
            h.h3.class("text-title").children("Set up your accounts"),
            h.p
              .class("text-muted-foreground text-sm")
              .children("Add the accounts you want to track. You can always add more later."),
          ),
          h.div.class("flex flex-col gap-4 rounded-md border p-4").children(
            h.div.class("grid gap-4 sm:grid-cols-2").children(
              Field(
                h,
                { label: "Account Name", for: "accountName" },
                Input(h, {
                  name: "accountName",
                  value: model.form.accountName ?? "",
                  placeholder: "e.g., Main Checking",
                  onInput: (value) => Message.FieldChanged({ name: "accountName", value }),
                }),
              ),
              Field(
                h,
                { label: "Type", for: "accountType" },
                NativeSelect(h, {
                  name: "accountType",
                  value: model.form.accountType ?? "checking",
                  options: [
                    { value: "checking", label: "Checking" },
                    { value: "savings", label: "Savings" },
                    { value: "credit", label: "Credit Card" },
                    { value: "cash", label: "Cash" },
                    { value: "investment", label: "Investment" },
                  ],
                  onChange: (value) => Message.FieldChanged({ name: "accountType", value }),
                }),
              ),
              Field(
                h,
                { label: "Currency", for: "accountCurrency" },
                NativeSelect(h, {
                  name: "accountCurrency",
                  value: model.form.accountCurrency ?? "KES",
                  options: currencies,
                  onChange: (value) => Message.FieldChanged({ name: "accountCurrency", value }),
                }),
              ),
              Field(
                h,
                { label: "Current Balance", for: "accountBalance" },
                Input(h, {
                  name: "accountBalance",
                  type: "number",
                  value: model.form.accountBalance ?? "",
                  placeholder: "0.00",
                  onInput: (value) => Message.FieldChanged({ name: "accountBalance", value }),
                }),
              ),
            ),
            Button(h, { className: "w-full", disabled: model.pending }, [
              Icon(h, { name: "plus" }),
              model.pending ? "Adding…" : "Add Account",
            ]).on("click", Message.AddAccount()),
          ),
          data.accounts.length > 0
            ? h.div.class("flex flex-col gap-2").children(
                Label(h, {}, [`Your Accounts (${data.accounts.length})`]),
                data.accounts.map((account) =>
                  h.div
                    .key(account.id)
                    .class("flex items-center justify-between rounded-md border p-3")
                    .children(
                      h.div.children(
                        h.p.class("text-sm").children(account.name),
                        h.p
                          .class("text-muted-foreground text-sm")
                          .children(
                            h.span.class("capitalize").children(account.type),
                            " • ",
                            h.span
                              .class("font-mono tabular-nums")
                              .children(formatCurrency(account.balance, account.currency)),
                          ),
                      ),
                      Button(
                        h,
                        {
                          variant: "ghost",
                          size: "icon",
                          label: `Delete account ${account.name}`,
                        },
                        [Icon(h, { name: "trash" })],
                      ).on("click", Message.RemoveAccount({ id: account.id })),
                    ),
                ),
              )
            : h.p
                .class("pt-4 text-center text-muted-foreground text-sm")
                .children("Add at least one account to continue"),
        );
      }
      if (model.step === 2) {
        return h.div.class("flex flex-col gap-6").children(
          h.div.children(
            h.h3.class("text-title").children("Customize your categories"),
            h.p
              .class("text-muted-foreground text-sm")
              .children(
                "We've added some default categories. You can add your own custom ones too.",
              ),
          ),
          data.categories.length > 0
            ? h.div.class("flex flex-col gap-2").children(
                Label(h, {}, [
                  data.categories.some((category) => category.isDefault)
                    ? "Default Categories"
                    : "Your Categories",
                ]),
                h.div.class("grid grid-cols-2 gap-2 sm:grid-cols-3").children(
                  data.categories.map((category) =>
                    h.div
                      .key(category.id)
                      .attrs({
                        class: "flex items-center gap-2 rounded-lg border p-2",
                        style: `border-color: ${safeColor(category.color) ?? "var(--border)"}`,
                      })
                      .children(
                        h.span.attrs({
                          class: "size-2.5 shrink-0 rounded-full",
                          style: `background-color: ${safeColor(category.color) ?? "var(--primary)"}`,
                        }),
                        h.span.class("text-sm").children(category.name),
                      ),
                  ),
                ),
              )
            : null,
          h.div.class("flex flex-col gap-4 rounded-md border p-4").children(
            Label(h, {}, ["Add Custom Category"]),
            h.div.class("grid gap-4 sm:grid-cols-2").children(
              Field(
                h,
                { label: "Name", for: "categoryName" },
                Input(h, {
                  name: "categoryName",
                  value: model.form.categoryName ?? "",
                  placeholder: "e.g., Groceries",
                  onInput: (value) => Message.FieldChanged({ name: "categoryName", value }),
                }),
              ),
              Field(
                h,
                { label: "Type", for: "categoryType" },
                NativeSelect(h, {
                  name: "categoryType",
                  value: model.form.categoryType ?? "expense",
                  options: [
                    { value: "expense", label: "Expense" },
                    { value: "income", label: "Income" },
                  ],
                  onChange: (value) => Message.FieldChanged({ name: "categoryType", value }),
                }),
              ),
            ),
            Button(h, { className: "w-full", disabled: model.pending }, [
              Icon(h, { name: "plus" }),
              model.pending ? "Adding…" : "Add Category",
            ]).on("click", Message.AddCategory()),
          ),
        );
      }
      if (model.step === 3) {
        const transactionType = model.form.transactionType === "income" ? "income" : "expense";
        return h.div.class("flex flex-col gap-6").children(
          h.div.children(
            h.h3.class("text-title").children("Add transactions"),
            h.p
              .class("text-muted-foreground text-sm")
              .children("Add a few recent transactions to get started. This step is optional."),
          ),
          h.div.class("flex flex-col gap-4 rounded-md border p-4").children(
            h.div.class("grid gap-4 sm:grid-cols-2").children(
              Field(
                h,
                { label: "Account", for: "transactionAccount" },
                NativeSelect(h, {
                  name: "transactionAccount",
                  value: model.form.transactionAccount ?? "",
                  placeholder: "Select account",
                  options: data.accounts.map((account) => ({
                    value: account.id,
                    label: account.name,
                  })),
                  onChange: (value) => Message.FieldChanged({ name: "transactionAccount", value }),
                }),
              ),
              Field(
                h,
                { label: "Category", for: "transactionCategory" },
                NativeSelect(h, {
                  name: "transactionCategory",
                  value: model.form.transactionCategory ?? "",
                  placeholder: "Select category",
                  options: data.categories
                    .filter((category) => category.type === transactionType)
                    .map((category) => ({ value: category.id, label: category.name })),
                  onChange: (value) => Message.FieldChanged({ name: "transactionCategory", value }),
                }),
              ),
              Field(
                h,
                { label: "Type", for: "transactionType" },
                NativeSelect(h, {
                  name: "transactionType",
                  value: transactionType,
                  options: [
                    { value: "expense", label: "Expense" },
                    { value: "income", label: "Income" },
                  ],
                  onChange: (value) => Message.FieldChanged({ name: "transactionType", value }),
                }),
              ),
              Field(
                h,
                { label: "Amount", for: "transactionAmount" },
                Input(h, {
                  name: "transactionAmount",
                  type: "number",
                  min: "0",
                  step: "0.01",
                  value: model.form.transactionAmount ?? "",
                  placeholder: "0.00",
                  onInput: (value) => Message.FieldChanged({ name: "transactionAmount", value }),
                }),
              ),
              Field(
                h,
                { label: "Description", for: "transactionDescription" },
                Input(h, {
                  name: "transactionDescription",
                  value: model.form.transactionDescription ?? "",
                  placeholder: "e.g., Grocery shopping",
                  onInput: (value) =>
                    Message.FieldChanged({ name: "transactionDescription", value }),
                }),
              ),
              Field(
                h,
                { label: "Date", for: "transactionDate" },
                Input(h, {
                  name: "transactionDate",
                  type: "date",
                  value: model.form.transactionDate ?? "",
                  onInput: (value) => Message.FieldChanged({ name: "transactionDate", value }),
                }),
              ),
            ),
            Button(h, { className: "w-full", disabled: model.pending }, [
              Icon(h, { name: "plus" }),
              model.pending ? "Adding…" : "Add Transaction",
            ]).on("click", Message.AddTransaction()),
          ),
          data.transactions.length > 0
            ? h.div.class("flex flex-col gap-2").children(
                data.transactions.slice(0, 5).map((transaction) =>
                  h.div
                    .key(transaction.id)
                    .class("flex items-center justify-between rounded-md border p-3")
                    .children(
                      h.div.children(
                        h.p.class("text-sm").children(transaction.description),
                        h.p
                          .class("text-muted-foreground text-sm")
                          .children(formatDate(transaction.date)),
                      ),
                      h.span
                        .class(cn("font-mono text-sm tabular-nums", transactionTextClass(transaction.type)))
                        .children(formatCurrency(transaction.amount, transaction.currency)),
                    ),
                ),
              )
            : null,
        );
      }
      return h.div
        .class("flex flex-col items-center justify-center gap-6 py-8 text-center")
        .children(
          h.div
            .class("flex h-20 w-20 items-center justify-center rounded-full bg-chart-2/10")
            .children(
              Icon(h, { name: "check-circle", weight: "fill", className: "size-8 text-chart-2" }),
            ),
          h.div
            .class("flex flex-col gap-2")
            .children(
              h.h2.class("text-page").children("Setup complete"),
            ),
          h.div.class("grid w-full max-w-md gap-3 rounded-lg border p-4 text-left").children(
            [
              ["Accounts", data.accounts.length],
              ["Categories", data.categories.length],
              ["Transactions", data.transactions.length],
            ].map(([label, count]) =>
              h.div
                .key(String(label))
                .class("flex items-center justify-between")
                .children(
                  h.span.class("text-muted-foreground").children(String(label)),
                  h.span.class("text-sm").children(String(count)),
                ),
            ),
          ),
          h.div
            .class("flex w-full max-w-md gap-3")
            .children(
              Button(h, { variant: "outline", className: "flex-1" }, ["Back"]).on(
                "click",
                Message.PreviousStep(),
              ),
              Button(h, { size: "lg", className: "flex-1" }, ["Go to Dashboard"]).on(
                "click",
                Message.NextStep(),
              ),
            ),
        );
    };

    return h.div.class("contents").children(
      DialogView(h, {
        key: "onboarding",
        open: model.onboardingOpen && loadedData !== null,
        title: "Get started",
        className:
          "p-0 md:max-w-4xl",
        onClose: Message.CloseOnboarding(),
        content: h.div.class("flex min-h-0 flex-1 flex-col").children(
          h.div.class("flex shrink-0 items-center justify-center px-6 py-4").children(
            h.div.class("flex w-full max-w-2xl items-center").children(
              steps.map((title, index) =>
                h.div
                  .key(title)
                  .class(cn("flex items-center", index < steps.length - 1 && "flex-1"))
                  .children(
                    h.div.class("flex flex-col items-center").children(
                      h.button
                        .attrs({
                          type: "button",
                          "aria-label": `Go to onboarding step ${index + 1}: ${title}`,
                          class: cn(
                            "flex size-11 items-center justify-center rounded-full border-2 transition-[background-color,color,border-color]",
                            index < model.step &&
                              "cursor-pointer border-primary bg-primary text-primary-foreground hover:scale-110",
                            index === model.step &&
                              "cursor-default border-primary bg-background text-primary",
                            index > model.step &&
                              "cursor-default border-muted bg-background text-muted-foreground",
                          ),
                        })
                        .disabled(index >= model.step)
                        .on("click", Message.GoToStep({ step: index }))
                        .children(
                          index < model.step
                            ? Icon(h, { name: "check", className: "size-5" })
                            : h.span.class("text-sm").children(String(index + 1)),
                        ),
                      h.span
                        .class(
                          cn(
                            "mt-2 hidden text-xs sm:block",
                            index <= model.step ? "text-foreground" : "text-muted-foreground",
                          ),
                        )
                        .children(title),
                    ),
                    index < steps.length - 1
                      ? h.div.attrs({
                          class: cn(
                            "mx-2 h-0.5 flex-1 transition-colors",
                            index < model.step ? "bg-primary" : "bg-muted",
                          ),
                        })
                      : null,
                  ),
              ),
            ),
          ),
          h.div
            .class("min-h-0 max-h-[620px] flex-1 overflow-y-auto px-6 py-2")
            .children(
              h.div.class("min-h-[300px]").children(onboardingContent()),
              model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
            ),
          model.step > 0 && model.step < steps.length - 1
            ? h.div
                .class("flex shrink-0 items-center justify-between border-t px-6 py-4")
                .children(
                  Button(h, { variant: "outline" }, ["Previous"]).on(
                    "click",
                    Message.PreviousStep(),
                  ),
                  Button(h, { disabled: model.step === 1 && data.accounts.length === 0 }, [
                    steps[model.step + 1] ?? "Next",
                  ]).on("click", Message.NextStep()),
                )
            : null,
        ),
      }),
      Page(h, [
        h.div
          .class("flex items-center justify-between")
          .children(
            h.h1.class("text-page").children("Dashboard"),
            h.p.class("shrink-0 whitespace-nowrap text-muted-foreground text-sm").children(`Last ${days} days`),
          ),
        templatesReady
          ? h.div.class("flex flex-wrap items-center gap-2").attrs({ "aria-label": "Quick Add" }).children(
          ...data.templates.slice(0, 4).map((template) => {
            const category = data.categories.find((item) => item.id === template.categoryId);
            return h.span.key(template.id).children(
              Button(h, {
                variant: "outline",
                size: "sm",
                disabled: model.pending,
                className: "rounded-full",
              }, [
                category ? CategoryGlyph(h, category.icon) : null,
                template.name,
                h.span.class("text-muted-foreground font-mono tabular-nums").children(formatCurrency(template.amount, template.currency)),
              ]).on("click", Message.LogQuickAdd({ id: template.id })),
            );
          }),
          h.a
            .attrs({
              href: href.quickAdd,
              class: "inline-flex min-h-11 items-center gap-1 rounded-full border border-dashed px-3 text-sm text-muted-foreground hover:bg-muted lg:min-h-8",
            })
            .children(Icon(h, { name: "lightning" }), data.templates.length > 0 ? "Manage Quick Add" : "Set up Quick Add"),
          model.quickAddNotice
            ? h.span.attrs({ role: "status", class: "text-muted-foreground text-sm" }).children(model.quickAddNotice)
            : null,
        )
          : h.div.class("flex min-h-11 flex-wrap items-center gap-2 lg:min-h-8").children(Skeleton(h, "h-11 w-28 lg:h-8"), Skeleton(h, "h-11 w-36 lg:h-8")),
        summaryReady
          ? h.div.class("grid gap-4 md:grid-cols-2 lg:grid-cols-4").children(
          StatCard(h, {
            title: "Total Balance",
            icon: Icon(h, { name: "wallet", className: "text-muted-foreground" }),
            value: formatCurrency(data.summary.netWorth, currency),
            caption: `${data.summary.netWorthChangePercent >= 0 ? "+" : ""}${data.summary.netWorthChangePercent.toFixed(1)}% vs previous ${days} days`,
          }),
          StatCard(h, {
            title: "Income",
            icon: Icon(h, { name: "arrow-up-right", className: "text-chart-2" }),
            value: `${signPrefix("+")}${formatCurrency(data.summary.totalIncome, currency)}`,
            valueClassName: "text-chart-2",
            caption: priorPeriodCaption(data.summary.incomeChangePercent, days),
          }),
          StatCard(h, {
            title: "Expenses",
            icon: Icon(h, { name: "arrow-down-right", className: "text-destructive" }),
            value: `${signPrefix("-")}${formatCurrency(data.summary.totalExpenses, currency)}`,
            valueClassName: "text-destructive",
            caption: priorPeriodCaption(data.summary.expenseChangePercent, days),
          }),
          StatCard(h, {
            title: "Net Change",
            icon: Icon(h, { name: "trend-up", className: "text-muted-foreground" }),
            value: `${netChange >= 0 ? "+" : ""}${formatCurrency(netChange, currency)}`,
            valueClassName: netChange >= 0 ? "text-chart-2" : "text-destructive",
            caption: undefined,
          }),
        )
          : h.div.class("grid gap-4 md:grid-cols-2 lg:grid-cols-4").children(
              Card(h, {}, [
                CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
                  CardTitle(h, {}, ["Total Balance"]),
                  Skeleton(h, "size-4"),
                ]),
                CardContent(h, {}, [Skeleton(h, "h-[1.5625rem] w-32"), Skeleton(h, "mt-2 h-3 w-24")]),
              ]),
              Card(h, {}, [
                CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
                  CardTitle(h, {}, ["Income"]),
                  Skeleton(h, "size-4"),
                ]),
                CardContent(h, {}, [Skeleton(h, "h-[1.5625rem] w-32"), Skeleton(h, "mt-2 h-3 w-24")]),
              ]),
              Card(h, {}, [
                CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
                  CardTitle(h, {}, ["Expenses"]),
                  Skeleton(h, "size-4"),
                ]),
                CardContent(h, {}, [Skeleton(h, "h-[1.5625rem] w-32"), Skeleton(h, "mt-2 h-3 w-24")]),
              ]),
              Card(h, {}, [
                CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
                  CardTitle(h, {}, ["Net Change"]),
                  Skeleton(h, "size-4"),
                ]),
                CardContent(h, {}, [Skeleton(h, "h-[1.5625rem] w-32")]),
              ]),
            ),
        h.div.class("grid gap-4 lg:grid-cols-7").children(
          Card(h, { className: "lg:col-span-3" }, [
            CardHeader(h, {}, [
              CardTitle(h, {}, ["Spending by Category"]),
            ]),
            CardContent(h, {}, [
              !chartsReady
                ? h.div.class("flex flex-col gap-4").children(
                    h.div.class("flex h-[200px] items-center justify-center").children(Skeleton(h, "size-[200px] rounded-full")),
                    h.div.class("flex flex-col gap-2").children(Skeleton(h, "h-4 w-24"), Skeleton(h, "h-5 w-full")),
                  )
                : spending.length > 0
                ? h.div.class("flex flex-col gap-4").children(
                    h.div.class("flex h-[200px] items-center justify-center").children(
                      PieChart(h, {
                        data: spending.map((item) => ({
                          label: item.categoryName,
                          value: item.amount,
                          color: safeColor(item.categoryColor),
                        })),
                        size: 200,
                        innerRadius: 60,
                        formatValue: (value) => formatCurrency(value, currency),
                        label: "Spending by category",
                        children: [
                          ...spending.map((_, index) => PieSlice({ index })),
                          PieCenter({
                            defaultLabel: "Spent",
                            formatValue: (value) => formatCurrency(value, currency),
                          }),
                        ],
                      }),
                    ),
                    h.div.class("flex flex-col gap-2").children(
                      spending.slice(0, 5).map((item) =>
                        h.div
                          .key(item.categoryId)
                          .class("flex items-center gap-2")
                          .children(
                            h.span.attrs({
                              class: "h-3 w-3 rounded-full",
                              style: `background-color: ${safeColor(item.categoryColor) ?? "var(--chart-1)"}`,
                            }),
                            h.span.class("min-w-0 flex-1 truncate text-sm").children(item.categoryName),
                            h.span
                              .class("shrink-0 whitespace-nowrap font-mono text-sm tabular-nums")
                              .children(formatCurrency(item.amount, currency)),
                            h.span
                              .class("font-mono text-muted-foreground text-xs tabular-nums")
                              .children(
                                formatPercent(
                                  spendingTotal > 0
                                    ? (item.amount / spendingTotal) * 100
                                    : item.percentage,
                                ),
                              ),
                          ),
                      ),
                    ),
                  )
                : h.div
                    .class("flex h-[200px] flex-col items-center justify-center text-muted-foreground")
                    .children(
                      Drawing(h, { name: "budget", animated: true, className: "w-20" }),
                      h.p.class("mt-2 text-muted-foreground text-sm").children("No spending data yet"),
                    ),
            ]),
          ]),
          Card(h, { className: "lg:col-span-4" }, [
            CardHeader(h, {}, [
              CardTitle(h, {}, ["Recent Transactions"]),
            ]),
            CardContent(h, {}, [
              h.div.class("h-[300px] overflow-y-auto").children(
                !recentReady
                  ? h.div.class("flex flex-col gap-4").children(
                      Skeleton(h, "h-11 w-full"),
                      Skeleton(h, "h-11 w-full"),
                      Skeleton(h, "h-11 w-full"),
                      Skeleton(h, "h-11 w-full"),
                    )
                  : data.recent.length > 0
                  ? h.div.class("flex flex-col gap-4").children(
                      data.recent.map((transaction) =>
                        h.a
                          .key(transaction.id)
                          .attrs({
                            href: href.transactions,
                            class:
                              "flex min-h-11 items-center gap-4 rounded-md outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50",
                          })
                          .children(
                            h.div
                              .class(
                                cn(
                                  "flex h-9 w-9 items-center justify-center rounded-full",
                                  transactionBgClass(transaction.type),
                                ),
                              )
                              .children(TransactionIcon(h, transaction.type)),
                            h.div
                              .class("flex min-w-0 flex-1 flex-col gap-1")
                              .children(
                                h.p
                                  .class("truncate text-sm leading-normal")
                                  .children(transaction.description),
                                h.p
                                  .class("whitespace-nowrap text-muted-foreground text-xs")
                                  .children(formatDate(transaction.date)),
                              ),
                            h.div
                              .class(
                                cn("shrink-0 whitespace-nowrap font-mono text-sm tabular-nums", transactionTextClass(transaction.type)),
                              )
                              .children(
                                `${signPrefix(transaction.type === "income" ? "+" : "-")}${formatCurrency(transaction.amount, transaction.currency)}`,
                              ),
                            Icon(h, { name: "caret-right", className: "size-3 shrink-0 text-muted-foreground" }),
                          ),
                      ),
                    )
                  : h.div
                      .class("flex h-[200px] flex-col items-center justify-center text-muted-foreground")
                      .children(
                        Drawing(h, { name: "receipt", animated: true, className: "w-20" }),
                        h.p.class("mt-2 text-muted-foreground text-sm").children("No transactions yet"),
                      ),
              ),
            ]),
          ]),
        ),
        h.div.class("grid gap-4 md:grid-cols-2").children(
          Card(h, {}, [
            CardHeader(h, {}, [
              CardTitle(h, {}, ["Accounts"]),
            ]),
            CardContent(h, {}, [
              !accountsReady
                ? h.div.class("flex flex-col gap-4").children(
                    Skeleton(h, "h-11 w-full"),
                  )
                : data.accounts.length > 0
                ? h.div.class("flex flex-col gap-4").children(
                    data.accounts.map((account) =>
                      h.a
                        .key(account.id)
                        .attrs({
                          href: href.account(account.id),
                          class:
                            "flex min-h-11 items-center gap-4 rounded-md outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50",
                        })
                        .children(
                          h.div
                            .class(
                              "flex h-9 w-9 items-center justify-center rounded-full bg-primary/10",
                            )
                            .children(
                              Icon(h, {
                                name: accountTypeIcon(account.type),
                                className: "size-4 text-primary",
                              }),
                            ),
                          h.div
                            .class("min-w-0 flex-1")
                            .children(
                              h.p.class("truncate text-sm").children(account.name),
                              h.p
                                .class("text-muted-foreground text-xs capitalize")
                                .children(account.type),
                            ),
                          h.p
                            .class("shrink-0 whitespace-nowrap font-mono text-sm tabular-nums")
                            .children(formatCurrency(account.balance, account.currency)),
                          Icon(h, { name: "caret-right", className: "size-3 shrink-0 text-muted-foreground" }),
                        ),
                    ),
                  )
                : h.div
                    .class("flex h-[150px] flex-col items-center justify-center text-muted-foreground")
                    .children(
                      Drawing(h, { name: "bank", animated: true, className: "w-20" }),
                      h.p.class("mt-2 text-muted-foreground text-sm").children("No accounts yet"),
                    ),
            ]),
          ]),
          Card(h, {}, [
            CardHeader(h, {}, [
              CardTitle(h, {}, ["Upcoming Renewals"]),
            ]),
            CardContent(h, {}, [
              !chartsReady
                ? Skeleton(h, "h-11 w-full")
                : data.charts.upcomingRenewals.length > 0
                ? h.div.class("flex flex-col gap-4").children(
                    data.charts.upcomingRenewals.map((subscription) =>
                      h.a
                        .key(subscription.id)
                        .attrs({
                          href: href.subscriptions,
                          class:
                            "flex min-h-11 items-center gap-4 rounded-md outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50",
                        })
                        .children(
                          h.div
                            .class(
                              "flex h-9 w-9 items-center justify-center rounded-full bg-primary/10",
                            )
                            .children(
                              Icon(h, {
                                name: "currency-dollar",
                                className: "size-4 text-primary",
                              }),
                            ),
                          h.div
                            .class("min-w-0 flex-1")
                            .children(
                              h.p.class("truncate text-sm").children(subscription.name),
                              h.p
                                .class("whitespace-nowrap text-muted-foreground text-xs")
                                .children(`Due ${formatDate(subscription.nextRenewalDate)}`),
                            ),
                          h.p
                            .class("shrink-0 whitespace-nowrap font-mono text-sm tabular-nums")
                            .children(formatCurrency(subscription.amount, subscription.currency)),
                          Icon(h, { name: "caret-right", className: "size-3 shrink-0 text-muted-foreground" }),
                        ),
                    ),
                  )
                : h.div
                    .class(
                      "flex h-[150px] flex-col items-center justify-center text-muted-foreground",
                    )
                    .children(
                      Drawing(h, { name: "subscriptions", animated: true, className: "w-20" }),
                      h.p.class("mt-2 text-muted-foreground text-sm").children("No upcoming renewals"),
                    ),
            ]),
          ]),
        ),
        Card(h, {}, [
          CardHeader(h, {}, [
            CardTitle(h, {}, ["Cash Flow"]),
          ]),
          CardContent(h, {}, [
            !chartsReady
              ? Skeleton(h, "h-[240px] w-full")
              : data.charts.cashflow.length > 0
              ? BarChart(h, {
                  id: "dashboard-cashflow",
                  data: data.charts.cashflow.map((period) => ({
                    name: formatDate(period.period),
                    income: period.income,
                    expenses: period.expenses,
                  })),
                  children: [
                    Grid(),
                    Bar({ dataKey: "income", label: "Income", fill: "var(--chart-positive)" }),
                    Bar({ dataKey: "expenses", label: "Expenses", fill: "var(--chart-negative)" }),
                    BarXAxis(),
                    YAxis({ formatValue: (value) => formatCurrency(value, currency) }),
                    ChartTooltip.child({
                      formatValue: (value) => formatCurrency(value, currency),
                      showCrosshair: false,
                      showDatePill: false,
                    }),
                  ],
                  height: 240,
                  label: "Income and expenses over time",
                })
              : h.div
                  .class("flex h-[200px] flex-col items-center justify-center text-muted-foreground")
                  .children(
                    Drawing(h, { name: "cash-flow", animated: true, className: "w-20" }),
                    h.p.class("mt-2 text-muted-foreground text-sm").children("No cash flow data yet"),
                  ),
          ]),
        ]),
      ]),
    );
  },
});
