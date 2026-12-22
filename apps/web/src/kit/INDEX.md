# Plutus UI Kit

**Phase 2: UI Kit & bklit Charts**

Maple-style effect/ui Design System with Tailwind v4 tokens matching ReUI Pro's financial aesthetic.

## Overview

The Plutus UI Kit is a **pure effect/ui** design system with **zero React dependencies**. All components use native DOM-based rendering following the TEA (The Elm Architecture) pattern established in Phase 1.

### Design Principles

1. **Pure effect/ui** - No React, no JSX, pure TypeScript functions returning HTML strings
2. **Tailwind v4** - Semantic design tokens using `@theme` with OKLCH color format
3. **bklit Design Language** - Gradients, patterns, fades, tooltips following ReUI Pro aesthetic
4. **Finance-First** - Components designed for financial dashboards and data visualization

## Quick Start

```typescript
import { Button, Badge, KpiTile, AreaChart } from "@/kit"

// Primitives
const button = Button({ variant: "default" }, "Click me")
const badge = Badge({ variant: "success-light" }, "Active")

// Finance composites
const kpi = KpiTile({
  title: "Total Balance",
  value: 125430.50,
  format: "currency",
  delta: { value: 8.5, period: "vs last month" },
})

// Charts
const chart = AreaChart({
  data: myData,
  width: 400,
  height: 200,
  valueFormat: "currency",
})
```

## Showcase

Visit `/kit` in the app to see all components in action.

---

## Package Structure

```
kit/
├── tokens.css              # Tailwind v4 @theme tokens
├── index.ts                # Main exports
├── showcase.ts             # Live documentation
├── primitives/
│   ├── html.ts             # Core HTML utilities (cx, html, svg)
│   ├── Button.ts           # Button, IconButton, ButtonGroup
│   ├── Badge.ts            # Badge, DeltaBadge, CountBadge, StatusDot
│   ├── Frame.ts            # Frame, Card, FrameHeader, FramePanel
│   ├── Input.ts            # Input, Textarea, Select, Checkbox, Switch
│   ├── Tabs.ts             # Tabs, TabsList, TabsTrigger, TabsContent
│   ├── Dialog.ts           # Dialog, Sheet
│   ├── Popover.ts          # Popover, Tooltip
│   ├── Alert.ts            # Alert, AlertDialog
│   ├── Progress.ts         # Progress, ProgressRing, Skeleton
│   ├── EmptyState.ts       # EmptyState
│   ├── Avatar.ts           # Avatar, AvatarGroup
│   ├── Separator.ts        # Separator
│   └── DataGrid.ts         # DataGrid with sorting/filtering/pagination
├── composites/
│   ├── KpiTile.ts          # KpiTile, KpiBand, RegionCard
│   ├── CommandBand.ts      # CommandBand, NetWorthBand, BalanceCard
│   ├── MetricDeepDive.ts   # MetricDeepDiveCard, CohortRow, CohortBreakdown
│   ├── SubscriptionCard.ts # QuickActionCard, SubscriptionCatalog
│   ├── LineItemForm.ts     # FormSection, LineItemsTable, InvoiceForm
│   └── SettingsShell.ts    # SettingsSection, DangerZone, ImportStepCard
└── charts/
    ├── core.ts             # Shared d3 utilities (scales, axes, gradients)
    ├── AreaChart.ts        # AreaChart, MultiAreaChart
    ├── BarChart.ts         # BarChart, ComparisonBarChart
    ├── SparklineChart.ts   # SparklineChart, TrendIndicator, CssSparkline
    ├── DonutChart.ts       # DonutChart, RingChart, MultiRingChart
    └── ProgressBarChart.ts # ProgressBarChart, CohortBar, GoalProgress
```

---

## Primitives

### Button

```typescript
Button({ variant: "default", size: "default", disabled: false }, "Label")
```

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `variant` | `"default" \| "secondary" \| "outline" \| "ghost" \| "destructive"` | `"default"` | Visual style |
| `size` | `"sm" \| "default" \| "lg" \| "icon" \| "icon-sm" \| "icon-xs"` | `"default"` | Button size |
| `disabled` | `boolean` | `false` | Disabled state |

### Badge

```typescript
Badge({ variant: "success-light" }, "Active")
DeltaBadge({ value: 12.5, suffix: "%" })
CountBadge({ count: 42 })
StatusDot({ status: "success" })
```

| Variant | Description |
|---------|-------------|
| `default` | Neutral badge |
| `secondary` | Secondary style |
| `success-light` | Light green background |
| `warning-light` | Light amber background |
| `destructive-light` | Light red background |
| `info-light` | Light blue background |
| `primary-light` | Light primary background |

### Frame / Card

```typescript
Frame(
  { variant: "elevated" },
  FrameHeader({}, FrameTitle({}, "Title")),
  FramePanel({}, "Content"),
  FrameFooter({}, "Footer")
)
```

| Variant | Description |
|---------|-------------|
| `default` | Standard card |
| `elevated` | Shadow and border |
| `outlined` | Border only |

### Input

```typescript
Input({ type: "email", placeholder: "you@example.com" })
Textarea({ rows: 4 })
Select({ id: "category" }, "<option>...</option>")
Checkbox({ id: "agree", label: "I agree" })
Switch({ id: "active", checked: true })
```

### DataGrid

```typescript
DataGrid({
  data: users,
  columns: [
    { key: "name", header: "Name", sortable: true },
    { key: "email", header: "Email" },
    { key: "balance", header: "Balance", align: "right", format: "currency" },
  ],
  pageSize: 10,
  selectable: true,
  onSelectionChange: (ids) => handleSelection(ids),
})
```

---

## Finance Composites

### KpiTile

Dashboard KPI tile with optional sparkline and delta.

```typescript
KpiTile({
  title: "Total Balance",
  value: 125430.50,
  format: "currency",
  delta: { value: 8.5, period: "vs last month" },
  sparkline: [65, 70, 68, 72, 78, 82, 85, 88, 92, 95],
})
```

### CommandBand

Dashboard header with title, KPIs, and actions.

```typescript
CommandBand({
  title: "Financial Dashboard",
  subtitle: "December 2026",
  kpis: [
    { label: "Balance", value: "$125,430", delta: "+8.5%" },
    { label: "Income", value: "$12,500", delta: "+12.3%" },
  ],
  actions: [Button({ size: "sm" }, "Export")],
})
```

### MetricDeepDiveCard

Metric analysis card with breakdown chart.

```typescript
MetricDeepDiveCard({
  title: "Monthly Spending",
  primaryMetric: { label: "Total", value: 8240, format: "currency" },
  breakdown: [
    { category: "Housing", value: 2800, percent: 34, color: "var(--color-chart-1)" },
    { category: "Food", value: 1200, percent: 14.5, color: "var(--color-chart-2)" },
  ],
})
```

---

## bklit Charts

### AreaChart

Smooth gradient area chart with optional comparison line.

```typescript
AreaChart({
  data: [{ date: new Date(), value: 100000, comparison: 95000 }],
  width: 400,
  height: 200,
  showComparison: true,
  valueFormat: "currency",
})
```

### BarChart

Grouped or stacked bar chart.

```typescript
BarChart({
  data: [{ category: "Jan", value: 4200 }],
  width: 400,
  height: 200,
  orientation: "vertical",
  stacked: false,
})
```

### SparklineChart

Compact inline sparkline.

```typescript
SparklineChart({
  data: [65, 70, 68, 72, 78, 82, 85],
  variant: "line", // "line" | "bar" | "area"
  width: 100,
  height: 32,
})
```

### DonutChart

Allocation ring with center metric and legend.

```typescript
DonutChart({
  data: [
    { id: "stocks", label: "Stocks", value: 65000 },
    { id: "bonds", label: "Bonds", value: 25000 },
  ],
  size: 180,
  centerValue: "$90K",
  centerLabel: "Total",
})
```

### ProgressBarChart

Goal and budget progress bars with hatched tracks.

```typescript
ProgressBarChart({
  value: 72,
  max: 100,
  label: "Monthly Budget",
  hatched: true,
})

GoalProgress({
  current: 15000,
  target: 25000,
  label: "Emergency Fund",
})

CohortBar({
  segments: [
    { id: "housing", label: "Housing", value: 2800, color: "..." },
    { id: "food", label: "Food", value: 1200, color: "..." },
  ],
})
```

---

## Design Tokens

The kit uses Tailwind v4 `@theme` tokens in `tokens.css`:

### Colors (OKLCH)

```css
--color-primary: oklch(0.6 0.15 250);      /* Blue */
--color-success: oklch(0.6 0.15 145);      /* Green */
--color-warning: oklch(0.7 0.15 85);       /* Amber */
--color-destructive: oklch(0.55 0.2 25);   /* Red */
```

### Chart Colors

```css
--color-chart-1: oklch(0.6 0.15 250);      /* Primary blue */
--color-chart-2: oklch(0.65 0.15 180);     /* Teal */
--color-chart-3: oklch(0.6 0.15 300);      /* Purple */
--color-chart-4: oklch(0.7 0.12 85);       /* Amber */
--color-chart-5: oklch(0.55 0.15 25);      /* Coral */
--color-chart-positive: oklch(0.6 0.15 145);
--color-chart-negative: oklch(0.55 0.2 25);
```

### Spacing

```css
--spacing-xs: 0.25rem;   /* 4px */
--spacing-sm: 0.5rem;    /* 8px */
--spacing-md: 1rem;      /* 16px */
--spacing-lg: 1.5rem;    /* 24px */
--spacing-xl: 2rem;      /* 32px */
```

---

## Dependencies

- **d3-scale** - Scale functions for charts
- **d3-shape** - Path generators for areas, lines, arcs
- **d3-array** - Array utilities (extent, min, max)

No React, no Recharts, no Zod.

---

## Testing

Components can be tested with any DOM testing library:

```typescript
import { Button } from "@/kit"

test("Button renders correctly", () => {
  const html = Button({ variant: "default" }, "Click me")
  expect(html).toContain('class="')
  expect(html).toContain("Click me")
})
```

For visual testing, visit `/kit` to see all components.

---

## Related

- **Phase 1**: Foundation (TEA architecture, routing, auth)
- **Phase 3**: Backend integration, data fetching, state management
