const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const TX_ID = "33333333-3333-4333-8333-333333333333";
const SUB_ID = "44444444-4444-4444-8444-444444444444";
const GOAL_ID = "55555555-5555-4555-8555-555555555555";
const INV_ID = "66666666-6666-4666-8666-666666666666";
const BUDGET_ID = "77777777-7777-4777-8777-777777777777";

export const fixtureAccountId = ACCOUNT_ID;

const account = {
  id: ACCOUNT_ID,
  name: "Everyday checking with a very long account name",
  type: "checking",
  currency: "KES",
  balance: 128450.55,
  isArchived: false,
  icon: null,
  color: null,
};

const category = {
  id: CATEGORY_ID,
  name: "Groceries",
  icon: "shopping-cart",
  color: "#3b82f6",
  type: "expense",
  isDefault: true,
};

const transaction = {
  id: TX_ID,
  accountId: ACCOUNT_ID,
  categoryId: CATEGORY_ID,
  type: "expense",
  amount: 2450,
  currency: "KES",
  convertedAmount: 2450,
  description: "Neighborhood supermarket weekly shop",
  date: "2026-12-28T12:00:00.000Z",
  subscriptionId: null,
  toAccountId: null,
  notes: null,
};

const settings = {
  id: "settings-1",
  baseCurrency: "KES",
  defaultAccountId: ACCOUNT_ID,
  notificationsEnabled: true,
  emailNotifications: true,
  dashboardDateRange: 30,
  onboardingCompleted: true,
  onboardingStep: 4,
  showCents: true,
  showSign: false,
  privacyMode: false,
};

const subscription = {
  id: SUB_ID,
  name: "Cloud storage",
  accountId: ACCOUNT_ID,
  categoryId: CATEGORY_ID,
  amount: 999,
  currency: "KES",
  frequency: "monthly",
  startDate: "2026-01-01",
  nextRenewalDate: "2027-01-01",
  status: "active",
  description: null,
  notifyDaysBefore: 3,
  autoRenew: true,
};

const budget = {
  id: BUDGET_ID,
  categoryId: CATEGORY_ID,
  amount: 20000,
  currency: "KES",
  period: "month",
  resetAnchor: "2026-12-01",
  accountIds: null,
  rolloverEnabled: false,
  rolloverBalance: 0,
  rolloverAnchor: null,
  sortOrder: 0,
};

const budgetStatus = {
  budget,
  category: { id: CATEGORY_ID, name: "Groceries", icon: "shopping-cart", color: "#3b82f6" },
  currency: "KES",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-31",
  limit: 20000,
  baseAmount: 20000,
  carryIn: null,
  spent: 2450,
  remaining: 17550,
  share: 0.12,
  elapsed: 0.9,
  daysLeft: 3,
  dailyAllowance: 5850,
  forecast: 8000,
  status: "onTrack",
  daily: [{ date: "2026-12-28", spent: 2450, cumulative: 2450 }],
  history: [{ start: "2026-11-01", end: "2026-11-30", limit: 20000, spent: 18000, over: false }],
};

const insights = {
  currency: "KES",
  period: {
    kind: "month",
    start: "2026-12-01",
    end: "2026-12-31",
    title: "December 2026",
    isCurrent: true,
  },
  previousPeriod: { start: "2026-11-01", end: "2026-11-30", title: "November 2026" },
  view: "expense",
  accountId: null,
  totals: { spent: 2450, income: 80000, transfers: 0, transfersIn: 0, transfersOut: 0, net: 77550 },
  previousTotals: {
    spent: 3000,
    income: 80000,
    transfers: 0,
    transfersIn: 0,
    transfersOut: 0,
    net: 77000,
  },
  comparison: {
    compares: true,
    current: 2450,
    previous: 3000,
    percent: -18.3,
    previousLabel: "November",
  },
  buckets: [
    { start: "2026-12-01", end: "2026-12-07", label: "1 Dec", unit: "week", value: 800 },
    { start: "2026-12-08", end: "2026-12-14", label: "8 Dec", unit: "week", value: 1650 },
  ],
  average: 1225,
  averageUnit: "week",
  forecast: 4000,
  categories: [
    {
      categoryId: CATEGORY_ID,
      name: "Groceries",
      icon: "shopping-cart",
      color: "#3b82f6",
      amount: 2450,
      percentage: 100,
      count: 1,
      previousAmount: 3000,
      changePercent: -18.3,
      buckets: [],
    },
  ],
  byAccount: [
    { accountId: ACCOUNT_ID, name: account.name, amount: 2450, percentage: 100, count: 1 },
  ],
  largest: [
    {
      id: TX_ID,
      description: transaction.description,
      amount: 2450,
      date: "2026-12-28",
      categoryName: "Groceries",
      categoryIcon: "shopping-cart",
      accountName: account.name,
    },
  ],
  recurring: {
    items: [
      {
        id: SUB_ID,
        name: subscription.name,
        amount: 999,
        frequency: "monthly",
        intervalCount: 1,
        monthly: 999,
        yearly: 11988,
        nextRenewalDate: "2027-01-01",
      },
    ],
    monthly: 999,
    yearly: 11988,
  },
  transfers: { buckets: [], list: [] },
  netWorth: {
    current: 128450.55,
    start: 120000,
    change: 8450.55,
    series: [120000, 128450.55],
    previousSeries: [118000, 120000],
  },
  savingsRate: 0.4,
  setAside: { amount: 10000, percentOfIncome: 12.5 },
  pace: [
    {
      id: GOAL_ID,
      name: "Emergency fund",
      kind: "savings",
      status: "On track",
      progress: 40,
      monthlyNeeded: 5000,
      monthsDifference: 0,
      targetAmount: 100000,
      currentAmount: 40000,
    },
  ],
};

export const populatedFixture = (path: string): unknown => {
  if (path === "/api/auth/me") {
    return {
      user: { id: "user-1", email: "audit@plutus.local", name: "Audit User", avatarUrl: null },
    };
  }
  if (path.startsWith("/api/user/settings")) return { settings };
  if (path.startsWith("/api/user/profile"))
    return { profile: { id: "user-1", name: "Audit User", avatar: null } };
  if (path.startsWith("/api/accounts/summary")) {
    return {
      summary: {
        byType: [{ type: "checking", totalBalance: 128450.55, count: 1 }],
        total: { totalBalance: 128450.55, count: 1 },
      },
    };
  }
  if (path.startsWith(`/api/accounts/${ACCOUNT_ID}`)) return { account };
  if (path.startsWith("/api/accounts")) return { accounts: [account] };
  if (path.startsWith("/api/categories")) return { categories: [category] };
  if (path.startsWith("/api/transactions/summary")) {
    return {
      summary: {
        income: 80000,
        expense: 2450,
        transfer: 0,
        incomeCount: 1,
        expenseCount: 1,
        transferCount: 0,
      },
    };
  }
  if (path.startsWith("/api/transactions")) return { transactions: [transaction], total: 1 };
  if (path.startsWith("/api/dashboard/summary")) {
    return {
      summary: {
        netWorth: 128450.55,
        netWorthChange: 8450.55,
        netWorthChangePercent: 7,
        totalIncome: 80000,
        totalExpenses: 2450,
        previousIncome: 78000,
        previousExpenses: 3000,
        incomeChangePercent: 2.5,
        expenseChangePercent: -18.3,
        totalSavings: 40000,
        totalInvestments: 25000,
        upcomingSubscriptions: 1,
        activeGoals: 1,
        accountsCount: 1,
        goalsProgress: 40,
        investmentGainLoss: 1200,
        investmentGainLossPercent: 5,
      },
    };
  }
  if (path.startsWith("/api/dashboard/charts")) {
    return {
      charts: {
        cashflow: [
          { period: "2026-12-01", income: 80000, expenses: 2450, net: 77550 },
          { period: "2026-12-15", income: 0, expenses: 1200, net: -1200 },
        ],
        spendingByCategory: [
          {
            categoryId: CATEGORY_ID,
            categoryName: "Groceries",
            categoryColor: "#3b82f6",
            amount: 2450,
            percentage: 100,
            transactionCount: 1,
          },
        ],
        portfolioHistory: [
          { date: "2026-12-01", value: 24000 },
          { date: "2026-12-28", value: 25000 },
        ],
        upcomingRenewals: [subscription],
      },
    };
  }
  if (path.startsWith("/api/dashboard/transactions")) {
    return {
      transactions: [
        {
          id: TX_ID,
          type: "expense",
          amount: 2450,
          currency: "KES",
          description: transaction.description,
          date: transaction.date,
          categoryName: "Groceries",
          categoryIcon: "shopping-cart",
          categoryColor: "#3b82f6",
          accountName: account.name,
        },
      ],
    };
  }
  if (path.startsWith("/api/subscriptions/upcoming")) return { renewals: [subscription] };
  if (path.startsWith("/api/subscriptions/summary")) {
    return {
      summary: {
        byStatusAndFrequency: [{ status: "active", frequency: "monthly", count: 1, total: 999 }],
        monthlyBurn: 999,
        yearlyBurn: 11988,
      },
    };
  }
  if (path.startsWith("/api/subscriptions")) return { subscriptions: [subscription] };
  if (path.startsWith("/api/investments/summary")) {
    return {
      summary: {
        byType: [
          {
            type: "etf",
            count: 1,
            currentValue: 25000,
            costBasis: 23800,
            gainLoss: 1200,
            percentage: 100,
          },
        ],
        total: {
          currentValue: 25000,
          costBasis: 23800,
          gainLoss: 1200,
          gainLossPercent: 5,
          count: 1,
        },
      },
    };
  }
  if (path.startsWith("/api/investments/history")) {
    return {
      history: [
        { date: "2026-12-01", value: 24000 },
        { date: "2026-12-28", value: 25000 },
      ],
    };
  }
  if (path.startsWith("/api/investments")) {
    return {
      investments: [
        {
          id: INV_ID,
          name: "World equity ETF",
          type: "etf",
          symbol: "VT",
          quantity: 10,
          purchasePrice: 2380,
          currentPrice: 2500,
          currency: "KES",
          purchaseDate: "2026-01-15",
          accountId: ACCOUNT_ID,
          notes: null,
        },
      ],
    };
  }
  if (path.startsWith("/api/goals/summary")) {
    return {
      summary: {
        activeCount: 1,
        completedCount: 0,
        totalTarget: 100000,
        totalCurrent: 40000,
        overallProgress: 40,
      },
    };
  }
  if (path.startsWith("/api/goals")) {
    return {
      goals: [
        {
          id: GOAL_ID,
          name: "Emergency fund",
          targetAmount: 100000,
          currentAmount: 40000,
          currency: "KES",
          targetDate: "2027-06-01",
          accountId: ACCOUNT_ID,
          icon: null,
          color: null,
          isCompleted: false,
          kind: "savings",
        },
      ],
    };
  }
  if (path.startsWith("/api/budgets/status")) return { currency: "KES", budgets: [budgetStatus] };
  if (path.startsWith("/api/budgets")) return { budgets: [budget] };
  if (path.startsWith("/api/insights/cashflow")) {
    return {
      cashflow: {
        currency: "KES",
        points: [
          {
            start: "2026-11-01",
            end: "2026-11-30",
            label: "Nov",
            income: 80000,
            spent: 3000,
            net: 77000,
          },
          {
            start: "2026-12-01",
            end: "2026-12-31",
            label: "Dec",
            income: 80000,
            spent: 2450,
            net: 77550,
          },
        ],
      },
    };
  }
  if (path.startsWith("/api/insights")) return { insights };
  if (path.startsWith("/api/notifications/unread-count")) return { count: 1 };
  if (path.startsWith("/api/notifications")) {
    return {
      notifications: [
        {
          id: "n1",
          type: "budget_exceeded",
          title: "Groceries over budget",
          message: "Spending passed the monthly limit.",
          isRead: false,
          relatedId: BUDGET_ID,
          createdAt: "2026-12-28T12:00:00.000Z",
        },
      ],
    };
  }
  if (path.startsWith("/api/activities")) {
    return {
      activities: [
        {
          id: "a1",
          type: "create_transaction",
          entityId: TX_ID,
          entityType: "transaction",
          description: "Added Neighborhood supermarket weekly shop",
          timestamp: "2026-12-28T12:00:00.000Z",
          metadata: null,
        },
      ],
    };
  }
  if (path.startsWith("/api/quick-add")) return { templates: [] };
  if (path.startsWith("/api/exchange-rates")) return { rates: [] };
  if (path.startsWith("/api/data/export")) return { transactions: [] };
  return {};
};

export const emptyFixture = (path: string): unknown => {
  if (path === "/api/auth/me") {
    return {
      user: { id: "user-1", email: "audit@plutus.local", name: "Audit User", avatarUrl: null },
    };
  }
  if (path.startsWith("/api/user/settings"))
    return { settings: { ...settings, onboardingCompleted: true } };
  if (path.startsWith("/api/accounts/summary")) {
    return { summary: { byType: [], total: { totalBalance: 0, count: 0 } } };
  }
  if (path.startsWith(`/api/accounts/${ACCOUNT_ID}`)) return { account: { ...account, balance: 0 } };
  if (path.startsWith("/api/accounts")) return { accounts: [] };
  if (path.startsWith("/api/categories")) return { categories: [] };
  if (path.startsWith("/api/transactions")) return { transactions: [], total: 0 };
  if (path.startsWith("/api/dashboard/summary")) {
    return {
      summary: {
        netWorth: 0,
        netWorthChange: 0,
        netWorthChangePercent: 0,
        totalIncome: 0,
        totalExpenses: 0,
        totalSavings: 0,
        totalInvestments: 0,
        upcomingSubscriptions: 0,
        activeGoals: 0,
        accountsCount: 0,
        goalsProgress: 0,
        investmentGainLoss: 0,
        investmentGainLossPercent: 0,
      },
    };
  }
  if (path.startsWith("/api/dashboard/charts")) {
    return {
      charts: { cashflow: [], spendingByCategory: [], portfolioHistory: [], upcomingRenewals: [] },
    };
  }
  if (path.startsWith("/api/dashboard/transactions")) return { transactions: [] };
  if (path.startsWith("/api/subscriptions/summary")) {
    return { summary: { byStatusAndFrequency: [], monthlyBurn: 0, yearlyBurn: 0 } };
  }
  if (path.startsWith("/api/subscriptions")) return { subscriptions: [], renewals: [] };
  if (path.startsWith("/api/investments/summary")) {
    return {
      summary: {
        byType: [],
        total: { currentValue: 0, costBasis: 0, gainLoss: 0, gainLossPercent: 0, count: 0 },
      },
    };
  }
  if (path.startsWith("/api/investments")) return { investments: [], history: [] };
  if (path.startsWith("/api/goals/summary")) {
    return {
      summary: {
        activeCount: 0,
        completedCount: 0,
        totalTarget: 0,
        totalCurrent: 0,
        overallProgress: 0,
      },
    };
  }
  if (path.startsWith("/api/goals")) return { goals: [] };
  if (path.startsWith("/api/budgets/status")) return { currency: "KES", budgets: [] };
  if (path.startsWith("/api/budgets")) return { budgets: [] };
  if (path.startsWith("/api/insights/cashflow"))
    return { cashflow: { currency: "KES", points: [] } };
  if (path.startsWith("/api/insights")) {
    return {
      insights: {
        ...insights,
        totals: { spent: 0, income: 0, transfers: 0, transfersIn: 0, transfersOut: 0, net: 0 },
        buckets: [],
        categories: [],
        byAccount: [],
        largest: [],
        recurring: { items: [], monthly: 0, yearly: 0 },
        pace: [],
      },
    };
  }
  if (path.startsWith("/api/notifications/unread-count")) return { count: 0 };
  if (path.startsWith("/api/notifications")) return { notifications: [] };
  if (path.startsWith("/api/activities")) return { activities: [] };
  if (path.startsWith("/api/quick-add")) return { templates: [] };
  return populatedFixture(path);
};
