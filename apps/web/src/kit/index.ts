/**
 * Plutus UI Kit - effect/ui Design System
 * 
 * Maple-style effect/ui Design System with Tailwind v4 tokens
 * matching ReUI Pro's financial aesthetic.
 * 
 * Zero React. Pure effect/ui DOM-based rendering.
 */

// Core HTML utilities
export {
	html,
	svg,
	cx,
	uid,
	escapeHtml,
	formatNumber,
	formatCurrency,
	formatPercent,
	formatDate,
	pluralize,
} from "./primitives/html"

// Primitives
export { Button, IconButton, type ButtonProps, type ButtonVariant, type ButtonSize } from "./primitives/Button"
export { Badge, DeltaBadge, CountBadge, StatusBadge, type BadgeProps, type BadgeVariant } from "./primitives/Badge"
export { Frame, FrameHeader, FrameTitle, FrameDescription, FramePanel, FrameFooter, Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, type FrameProps, type FrameHeaderProps, type FrameTitleProps, type FrameDescriptionProps, type FramePanelProps, type FrameFooterProps, type FrameVariant, type FrameSpacing } from "./primitives/Frame"
export { Input, Textarea, InputGroup, InputGroupAddon, InputGroupInput, Select, Checkbox, Switch, type InputProps, type TextareaProps, type InputGroupProps, type SelectProps, type SelectOption, type CheckboxProps, type SwitchProps } from "./primitives/Input"
export { Tabs, TabPanel, TabsContainer, type TabsProps, type Tab, type TabPanelProps } from "./primitives/Tabs"
export { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogDescription, DialogContent, DialogFooter, DialogClose, ConfirmDialog, type DialogProps } from "./primitives/Dialog"
export { Sheet, SheetBackdrop, SheetHeader, SheetTitle, SheetDescription, SheetContent, SheetFooter, SheetClose, DetailSheet, type SheetProps, type SheetSide, type DetailSheetProps } from "./primitives/Sheet"
export { Popover, PopoverContent, DropdownMenu, type PopoverProps, type PopoverSide, type PopoverAlign, type DropdownMenuProps, type DropdownMenuItem } from "./primitives/Popover"
export { Tooltip, TooltipContent, TooltipAccessible, type TooltipProps, type TooltipSide } from "./primitives/Tooltip"
export { Alert, AlertTitle, AlertDescription, AlertActions, AlertIcons, type AlertProps, type AlertVariant } from "./primitives/Alert"
export { Progress, HatchedProgress, CircularProgress, type ProgressProps, type ProgressVariant, type HatchedProgressProps, type CircularProgressProps } from "./primitives/Progress"
export { Skeleton, SkeletonText, SkeletonCircle, SkeletonCard, SkeletonTableRow, SkeletonDataGrid, SkeletonChart, SkeletonKpiTile, type SkeletonProps } from "./primitives/Skeleton"
export { EmptyState, EmptyStateHeader, EmptyStateMedia, EmptyStateTitle, EmptyStateDescription, EmptyStateContent, EmptyStateIcons, EmptySearchResults, EmptyData, type EmptyStateProps, type EmptyStateMediaProps } from "./primitives/EmptyState"
export { Avatar, AvatarGroup, type AvatarProps, type AvatarGroupProps, type AvatarSize } from "./primitives/Avatar"
export { Separator, DotSeparator, type SeparatorProps } from "./primitives/Separator"
export { DataGrid, DataGridPagination, SelectionBar, GridToolbar, type DataGridProps, type DataGridColumn, type DataGridSettings, type SortState, type PaginationState, type SelectionState, type SelectionBarProps, type GridToolbarProps } from "./primitives/DataGrid"

// Finance composites
export { KpiTile, KpiBand, RegionCard, type KpiTileProps, type KpiBandProps, type RegionCardProps } from "./composites/KpiTile"
export { CommandBand, NetWorthBand, BalanceCard, type CommandBandProps, type NetWorthBandProps, type BalanceCardProps } from "./composites/CommandBand"
export { MetricDeepDiveCard, CohortRow, CohortBreakdown, type MetricDeepDiveProps, type CohortRowProps, type CohortBreakdownProps } from "./composites/MetricDeepDive"
export { QuickActionCard, QuickActionsRow, SubscriptionCatalog, type QuickActionCardProps, type QuickActionsRowProps, type SubscriptionCatalogProps, type SubscriptionRowProps } from "./composites/SubscriptionCard"
export { FormSection, FormField, LineItemsTable, TotalsPanel, InvoiceForm, type FormSectionProps, type FormFieldProps, type LineItemsTableProps, type TotalsPanelProps, type InvoiceFormProps, type LineItem } from "./composites/LineItemForm"
export { SettingsSection, SettingsRow, DangerZone, SettingsShell, ImportStepCard, SettingsCard, type SettingsSectionProps, type SettingsRowProps, type DangerZoneProps, type SettingsShellProps, type ImportStepCardProps, type ImportServiceProps, type SettingsNavItem, type SettingsCardProps } from "./composites/SettingsShell"

// Charts
export {
	// Core
	calcDimensions,
	createLinearScale,
	createTimeScale,
	createBandScale,
	createGradient,
	createPattern,
	CHART_COLORS,
	type ChartMargin,
	type ChartDimensions,
	type GradientStop,
	// Area
	AreaChart,
	MultiAreaChart,
	type AreaDataPoint,
	type AreaChartProps,
	// Bar
	BarChart,
	ComparisonBarChart,
	waterfallData,
	type BarDataPoint,
	type BarChartProps,
	// Sparkline
	SparklineChart,
	TrendIndicator,
	CssSparkline,
	type SparklineChartProps,
	// Donut
	DonutChart,
	RingChart,
	MultiRingChart,
	type DonutSegment,
	type DonutChartProps,
	// Progress
	ProgressBarChart,
	CohortBar,
	GoalProgress,
	BudgetProgress,
	StackedProgress,
	type ProgressBarChartProps,
	type CohortSegment,
	type CohortBarProps,
} from "./charts"
