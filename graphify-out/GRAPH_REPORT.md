# Graph Report - rekap-penjualan-online  (2026-12-29)

## Corpus Check
- 249 files · ~192,408 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2152 nodes · 4920 edges · 145 communities (126 shown, 19 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 34 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9ee904d5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- googleReview.ts
- OutletAdminClient.tsx
- MasterTableSkeleton.tsx
- ProductsClient.tsx
- auth.ts
- public.get_dashboard_summary
- public.get_dashboard_summary
- BundlingInputTab.tsx
- public.get_dashboard_summary
- public.get_dashboard_summary
- user-presence/page.tsx
- public.get_dashboard_summary
- DashboardClient.tsx
- public.get_dashboard_summary
- requireProfile
- public.get_dashboard_summary
- queryString
- public.get_dashboard_summary
- tiktokData.ts
- dashboardData.ts
- mastersCache.ts
- statementData.ts
- compilerOptions
- Toast.tsx
- TransactionsClient.tsx
- StatementFormTab.tsx
- createClient
- transactions/page.tsx
- MobileNavbar.tsx
- SurveysClient.tsx
- devDependencies
- urlParams.ts
- dependencies
- dashboard/page.tsx
- Supabase SQL Migrations 002–031
- December 2026 Minimalist Overhaul, Rebrand & Design Standardization (§8)
- manifest.json
- isValidDateKey
- DashboardCharts.tsx
- statements/actions.ts
- date.ts
- schema.sql
- API Route Auth Invariant (src/proxy.test.ts)
- public.get_dashboard_summary
- routeMemory.ts
- jwks.ts
- public.get_transaction_order_page
- StatementListTab.tsx
- filterPresets.ts
- DESIGN_SYSTEM.md (Rajaklana Ops Design System)
- public.get_survey_report
- DOCUMENTATION.md (Rajaklana Ops Application Documentation)
- public.outlets
- public.get_tiktok_monitoring
- AdCostsClient.tsx
- app/layout.tsx
- tiktokEmbed.ts
- public.get_transaction_order_page
- public.get_survey_report
- Administrasi Outlet Module (/outlet-admin)
- package.json
- ad-costs/actions.ts
- formDraft.ts
- users/actions.test.ts
- public.get_transaction_order_page
- public.get_transaction_order_page
- Master Data CRUD Module (/masters/* & Bulk Inline Product Editor)
- statements/actions.test.ts
- transactions/actions.ts
- public.get_transaction_order_page
- 023_tiktok_content_monitoring.sql
- 025_promo_bundling.sql
- public.get_transaction_order_page
- navProgress.ts
- transactions/export/route.test.ts
- Sidebar.tsx
- (app)/layout.tsx
- 009_surveys.sql
- public.get_revenue_matrix
- 031_outlet_administration.sql
- Laporan Matriks Omset Harian (Crosstab Pivot)
- evidence/route.test.ts
- auth.test.ts
- mastersCache.test.ts
- dashboardData.test.ts
- signatures/route.test.ts
- 006_product_variant_prices.sql
- public.daily_ad_costs
- public.get_transactions_summary
- update_schema.js
- reveal-password/route.test.ts
- google-review-preview/route.test.ts
- middleware.ts
- public.survey_question_answers
- dashboard/export/route.ts
- resolve-embed/route.test.ts
- createAdminClient
- products/actions.test.ts
- outlet-admin/actions.test.ts
- 008_user_presence.sql
- OutletGeofenceMap.tsx
- 022_performance_optimizations.sql
- sw.js
- regions
- Database Table: survey_answers
- exceljs
- lucide-react
- next
- next.config.mjs
- next-env.d.ts
- recharts
- zod
- @types/react
- tailwind.config.ts
- public.bundling_cashiers
- public.product_statements
- public.tiktok_accounts
- public.tiktok_content_logs
- public.transactions
- public.food_merchants
- public.transactions
- buildInsights
- transactions/actions.test.ts
- matrix/route.test.ts
- useStatementSignatures
- useScrollLock

## God Nodes (most connected - your core abstractions)
1. `createClient` - 123 edges
2. `requireProfile()` - 68 edges
3. `cn()` - 63 edges
4. `requireAdmin()` - 52 edges
5. `todayWIBKey()` - 43 edges
6. `public.get_dashboard_summary()` - 42 edges
7. `public.get_dashboard_summary()` - 42 edges
8. `public.get_dashboard_summary()` - 41 edges
9. `public.get_dashboard_summary()` - 35 edges
10. `toast()` - 34 edges

## Surprising Connections (you probably didn't know these)
- `New Page & Feature UI Checklist` --semantically_similar_to--> `Centralized Navigation Registration Rule`  [INFERRED] [semantically similar]
  DESIGN_SYSTEM.md → AGENTS.md
- `API: POST /api/outlet-admin/reveal-password` --implements--> `API Route Auth Invariant (src/proxy.test.ts)`  [INFERRED]
  DOCUMENTATION.md → AGENTS.md
- `API: POST /api/presence` --implements--> `API Route Auth Invariant (src/proxy.test.ts)`  [INFERRED]
  DOCUMENTATION.md → AGENTS.md
- `API: POST /api/tiktok/resolve-embed` --implements--> `API Route Auth Invariant (src/proxy.test.ts)`  [INFERRED]
  DOCUMENTATION.md → AGENTS.md
- `AES-256-GCM Secret Encryption (src/lib/secretCrypto.ts)` --semantically_similar_to--> `User Online Monitoring Feature (/masters/user-presence)`  [INFERRED] [semantically similar]
  AGENTS.md → DOCUMENTATION.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Rajaklana Ops Documentation Governance Hierarchy** — agents_doc, design_system_doc, agents_rules_design_system_rule, agent_doc, documentation_doc, readme_doc, ui_ux_audit_doc [INFERRED 0.85]
- **Core Sales Transaction Relational Schema** — documentation_outlets_table, documentation_food_merchants_table, documentation_product_variants_table, documentation_profiles_table, documentation_transactions_table, documentation_daily_ad_costs_table [EXTRACTED 1.00]
- **Mandatory Reusable UI Component Suite** — design_system_modal_component, design_system_confirm_dialog, design_system_empty_state, design_system_error_state, design_system_skeleton_loading, design_system_use_scroll_lock, design_system_toast_system [EXTRACTED 1.00]

## Communities (145 total, 19 thin omitted)

### Community 0 - "googleReview.ts"
Cohesion: 0.16
Nodes (29): POST(), PreviewBodySchema, resolveStatementGoogleReview(), GoogleReviewCard(), GoogleReviewInputSection(), sourceBadgeLabel(), decodeHtmlEntities(), extractCanonicalReviewToken() (+21 more)

### Community 1 - "OutletAdminClient.tsx"
Cohesion: 0.09
Nodes (44): canAccessOutlet(), deleteMerchantAccount(), MerchantAccountSchema, OutletProfileSchema, saveMerchantAccount(), saveOutletProfile(), UuidSchema, copyTextToClipboard() (+36 more)

### Community 2 - "MasterTableSkeleton.tsx"
Cohesion: 0.07
Nodes (4): MasterTableSkeleton(), Skeleton(), SkeletonCard(), SkeletonText()

### Community 3 - "ProductsClient.tsx"
Cohesion: 0.05
Nodes (89): createMerchant(), deleteMerchant(), parsePayload(), updateMerchant(), MerchantForm(), MerchantsClient(), Row, dynamic (+81 more)

### Community 4 - "auth.ts"
Cohesion: 0.12
Nodes (20): POST(), RequestSchema, GET(), UuidSchema, ALLOWED_MIME_EXT, ensureBucketExists(), POST(), UuidSchema (+12 more)

### Community 5 - "public.get_dashboard_summary"
Cohesion: 0.06
Nodes (42): public.get_dashboard_summary(), public.get_transaction_order_page(), public.get_transactions_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals (+34 more)

### Community 6 - "public.get_dashboard_summary"
Cohesion: 0.06
Nodes (41): public.get_dashboard_summary(), public.get_transaction_order_page(), public.get_transactions_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals (+33 more)

### Community 7 - "BundlingInputTab.tsx"
Cohesion: 0.13
Nodes (30): AdCostsClient(), BundlingClient(), Option, TABS, BundlingCashier, BundlingCashierReportRow, BundlingDatePreset, BundlingFilter (+22 more)

### Community 8 - "public.get_dashboard_summary"
Cohesion: 0.05
Nodes (38): public.get_dashboard_summary(), comparison_rows, current_ad, current_range_tx, current_totals, current_tx, current_tx_totals, daily (+30 more)

### Community 9 - "public.get_dashboard_summary"
Cohesion: 0.05
Nodes (37): current_orders, public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx_totals, daily, daily_ad (+29 more)

### Community 10 - "user-presence/page.tsx"
Cohesion: 0.10
Nodes (30): clean(), getClientIp(), getLocation(), lastHeartbeatByUser, POST(), pruneHeartbeatCache(), readBody(), deviceText() (+22 more)

### Community 11 - "public.get_dashboard_summary"
Cohesion: 0.05
Nodes (37): public.get_dashboard_summary(), comparison_rows, current_ad, current_range_tx, current_totals, current_tx, current_tx_totals, daily (+29 more)

### Community 12 - "DashboardClient.tsx"
Cohesion: 0.07
Nodes (24): buildTransactionUrl(), ComparisonCard(), DashboardFilter, DashboardFilterKey, DashboardTab, DatePreset, DayOfWeekTab, DeclineTable() (+16 more)

### Community 13 - "public.get_dashboard_summary"
Cohesion: 0.06
Nodes (35): public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals, daily, daily_ad (+27 more)

### Community 14 - "requireProfile"
Cohesion: 0.16
Nodes (29): AccountSchema, ContentLogSchema, createTikTokAccount(), createTikTokContentLog(), createTikTokEditor(), deleteTikTokAccount(), deleteTikTokContentLog(), deleteTikTokEditor() (+21 more)

### Community 15 - "public.get_dashboard_summary"
Cohesion: 0.06
Nodes (33): public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals, daily, daily_ad (+25 more)

### Community 16 - "queryString"
Cohesion: 0.36
Nodes (8): getStatementPresetRange(), StatementsClient(), TikTokClient(), getTikTokPresetRange(), clearScopedFilterParams(), queryString(), scopedName(), setScopedFilterParams()

### Community 17 - "public.get_dashboard_summary"
Cohesion: 0.06
Nodes (32): public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals, daily, daily_ad (+24 more)

### Community 18 - "tiktokData.ts"
Cohesion: 0.11
Nodes (40): Option, TABS, formatDaysAgoID(), getTikTokAccountHref(), getTikTokDefaultRange(), hasActiveTikTokFilter(), TikTokAccount, TikTokAccountRadarItem (+32 more)

### Community 19 - "dashboardData.ts"
Cohesion: 0.13
Nodes (27): buildComparison(), buildComparisonRows(), buildDaily(), buildDashboardData(), buildDayOfWeek(), buildDeclines(), buildHourly(), buildIncreases() (+19 more)

### Community 20 - "mastersCache.ts"
Cohesion: 0.08
Nodes (33): dynamic, ProductsPage(), dynamic, normalizeReportRpc(), SP, StatementsPage(), normalizeStatementStatus(), normalizeStatementTab() (+25 more)

### Community 21 - "statementData.ts"
Cohesion: 0.11
Nodes (22): EMPTY_STATEMENT_REPORT, formatLongDateID(), formatStatementProductLine(), longDateFormatterID, MAX_SIGNATURE_DATA_LENGTH, ProductStatement, StatementCategoryReportRow, statementEvidenceUrl() (+14 more)

### Community 22 - "compilerOptions"
Cohesion: 0.07
Nodes (28): dom, dom.iterable, esnext, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts (+20 more)

### Community 23 - "Toast.tsx"
Cohesion: 0.09
Nodes (37): AnswerSchema, checkboxValue(), createSurveyAnswer(), createSurveyQuestion(), IdSchema, parseAnswer(), parseQuestion(), QuestionSchema (+29 more)

### Community 24 - "TransactionsClient.tsx"
Cohesion: 0.11
Nodes (36): EditLogForm(), TransactionGroup, TransactionVariant, buildDuplicateOrderSeed(), buildSaveAndNewResetState(), EditOrderSnapshot, formatNumberInput(), getMerchantVariantPrice() (+28 more)

### Community 25 - "StatementFormTab.tsx"
Cohesion: 0.19
Nodes (17): GoogleReviewDuplicate, defaultDivisionForOutlet(), formatFileSize(), MAX_STATEMENT_PHOTOS, normalizeNameKey(), resolveMatchedCashierId(), DraftItem, makeDraftItem() (+9 more)

### Community 26 - "createClient"
Cohesion: 0.20
Nodes (22): CashierSchema, createBundlingCashier(), createBundlingPackage(), createBundlingSale(), deleteBundlingCashier(), deleteBundlingPackage(), deleteBundlingSale(), importBundlingCashiers() (+14 more)

### Community 27 - "transactions/page.tsx"
Cohesion: 0.16
Nodes (18): dynamic, normalizeNumber(), normalizeOrderPage(), normalizeSummary(), sanitizeSearchTerm(), SP, TransactionsPage(), EMPTY_TRANSACTION_ORDER_PAGE (+10 more)

### Community 28 - "MobileNavbar.tsx"
Cohesion: 0.17
Nodes (20): ICON_MAP, MobileBottomTabContent(), MobileNavbar(), MobilePopupItemContent(), clearModalStack(), getModalStackSize(), isTopModal(), modalStack (+12 more)

### Community 29 - "SurveysClient.tsx"
Cohesion: 0.06
Nodes (51): dynamic, EMPTY_REPORT_DATA, fetchAll(), formatLoadError(), LoadResult, normalizeRpcReport(), QueryBuilder, QueryError (+43 more)

### Community 30 - "devDependencies"
Cohesion: 0.10
Nodes (21): autoprefixer, eslint, eslint-config-next, devDependencies, autoprefixer, eslint, eslint-config-next, postcss (+13 more)

### Community 31 - "urlParams.ts"
Cohesion: 0.23
Nodes (13): NavItem(), applyTheme(), readStoredTheme(), ThemeToggle(), copyPersistentUrlParams(), FILTER_KEYS, FILTER_PREFIX, FilterScope (+5 more)

### Community 32 - "dependencies"
Cohesion: 0.11
Nodes (19): class-variance-authority, clsx, date-fns, leaflet, dependencies, class-variance-authority, clsx, date-fns (+11 more)

### Community 33 - "dashboard/page.tsx"
Cohesion: 0.14
Nodes (11): DashboardData, Merchant, Option, Variant, DashboardRpcResult, dynamic, emptyLoadResult(), LoadResult (+3 more)

### Community 34 - "Supabase SQL Migrations 002–031"
Cohesion: 0.12
Nodes (18): Git & Vercel Deploy Policy, Private Schema RLS Helpers (private.is_super_admin, private.my_outlet_id), Supabase Migration Execution Rule, API: POST /api/tiktok/resolve-embed, Authentication, Session Middleware (src/proxy.ts) & API Auth Invariant, Promo Bundling Tables (bundling_packages, bundling_cashiers, bundling_sales), Supabase SQL Migrations 002–031, Berita Acara Tables & Private Bucket (product_statements*, spv_signature_profiles, product-statement-evidence) (+10 more)

### Community 35 - "December 2026 Minimalist Overhaul, Rebrand & Design Standardization (§8)"
Cohesion: 0.14
Nodes (18): Centralized Navigation Registration Rule, React Compiler ESLint Rules, Agent 10-Point UI Enforcement Checklist, TDD & Pre-Completion Verification Gate, Clean Minimalist Operational SaaS Philosophy, Concentric Border Radius Scale (rounded-3xl to rounded-full), CSS Color & Surface Tokens (src/app/globals.css), Motion, PageTransition, macOS Popup & Reduced Motion Rules (+10 more)

### Community 36 - "manifest.json"
Cohesion: 0.11
Nodes (17): background_color, categories, description, dir, display, icons, id, lang (+9 more)

### Community 37 - "isValidDateKey"
Cohesion: 0.09
Nodes (40): GET(), ALLOWED_GROUP_BY, GET(), applyDataRowBorder(), dynamic, GET(), sanitizeSearchTerm(), THIN_CELL_BORDER (+32 more)

### Community 38 - "DashboardCharts.tsx"
Cohesion: 0.09
Nodes (25): DASHBOARD_CHART_MARGIN, DASHBOARD_TOOLTIP_CONTENT_STYLE, DASHBOARD_TOOLTIP_ITEM_STYLE, DASHBOARD_TOOLTIP_LABEL_STYLE, DashboardTooltipItem, DashboardTooltipValueFormatter, DAY_OF_WEEK_COLORS, DayOfWeekTab (+17 more)

### Community 39 - "statements/actions.ts"
Cohesion: 0.19
Nodes (18): ApproveInputSchema, approveProductStatement(), createProductStatement(), deleteSpvSignatureProfile(), GoogleReviewSnapshotSchema, ItemInputSchema, RejectInputSchema, rejectProductStatement() (+10 more)

### Community 40 - "date.ts"
Cohesion: 0.09
Nodes (46): MATRIX_CLIENT_CACHE, MatrixClient(), readMatrixCache(), writeMatrixCache(), computeMatrixRange(), dateKeyToNoonUTC(), MerchantGroup, MetricType (+38 more)

### Community 41 - "schema.sql"
Cohesion: 0.19
Nodes (14): public.set_updated_at, trg_ad_costs_updated_at, trg_bundling_cashiers_updated_at, trg_bundling_packages_updated_at, trg_bundling_sales_updated_at, trg_survey_answers_updated_at, trg_survey_question_answers_updated_at, trg_survey_questions_updated_at (+6 more)

### Community 42 - "API Route Auth Invariant (src/proxy.test.ts)"
Cohesion: 0.16
Nodes (17): API Route Auth Invariant (src/proxy.test.ts), API: POST /api/dashboard/export (.xlsx), API: GET /api/dashboard/transactions, API: POST /api/product-statements/evidence, API: GET /api/product-statements/evidence/[photoId], API: POST /api/product-statements/google-review-preview, API: GET /api/product-statements/[id]/signatures, Biaya Iklan Harian Feature (/ad-costs) (+9 more)

### Community 43 - "public.get_dashboard_summary"
Cohesion: 0.12
Nodes (16): metrics_array, public.get_dashboard_summary(), current_ad, current_totals, current_tx, current_tx_totals, fake_totals, fake_tx (+8 more)

### Community 44 - "routeMemory.ts"
Cohesion: 0.24
Nodes (14): RouteMemoryTracker(), clearRouteMemory(), getRememberedHref(), hydrateFromStorage(), KNOWN_MENU_ROUTES, listeners, memoryCache, normalizeRouteBase() (+6 more)

### Community 45 - "jwks.ts"
Cohesion: 0.19
Nodes (14): CachedJwksEntry, ClaimsAuthClient, createTimeoutSignal(), extractUserId(), fetchJwksFromSupabase(), getCachedJwks(), getJwksEndpointUrl(), getVerifiedUserIdFromClient() (+6 more)

### Community 46 - "public.get_transaction_order_page"
Cohesion: 0.19
Nodes (16): public.food_merchants, public.get_revenue_matrix(), public.get_transaction_order_page(), public.get_transactions_summary(), public.product_variant_prices, public.product_variants, public.transactions, filtered_tx (+8 more)

### Community 47 - "StatementListTab.tsx"
Cohesion: 0.09
Nodes (35): calculateItemsTotalHpp(), calculateItemsTotalQty(), hasActiveStatementFilter(), SpvSignatureProfile, StatementCashierSuggestion, StatementCategory, StatementDatePreset, StatementFilter (+27 more)

### Community 48 - "filterPresets.ts"
Cohesion: 0.19
Nodes (13): FilterBar(), FilterBarAdvancedSection, FilterBarProps, FilterBarSection, FilterPresetPill(), DATE_PRESET_LABELS, DatePresetKey, EXTENDED_DATE_PRESETS (+5 more)

### Community 49 - "DESIGN_SYSTEM.md (Rajaklana Ops Design System)"
Cohesion: 0.27
Nodes (14): Component & UI Conventions (Single H1 text-xl sm:text-2xl, Modal, useScrollLock, Empty/Error, Skeleton, Toast), ConfirmDialog Component (src/components/ui/ConfirmDialog.tsx), DESIGN_SYSTEM.md (Rajaklana Ops Design System), EmptyState Component (src/components/ui/EmptyState.tsx), ErrorState Component (src/components/ui/ErrorState.tsx), Modal Component (src/components/ui/Modal.tsx), Skeleton Loading Components (Skeleton, SkeletonRows, MasterTableSkeleton), Toast Notification System (src/components/Toast.tsx) (+6 more)

### Community 50 - "public.get_survey_report"
Cohesion: 0.18
Nodes (14): public.get_survey_report(), public.survey_answers, public.survey_question_answers, public.survey_questions, public.survey_responses, answer_counts, answers_by_question, filtered_responses (+6 more)

### Community 51 - "DOCUMENTATION.md (Rajaklana Ops Application Documentation)"
Cohesion: 0.27
Nodes (13): agent.md (Legacy AI Agent Instructions — Backward Compatible), AGENTS.md (Rajaklana Ops Agent Guide), .env.local Protection Rule, Graphify Knowledge Graph Workflow, .agents/rules/design-system.md (Design System Rule), DOCUMENTATION.md (Rajaklana Ops Application Documentation), RPC: public.get_survey_report, Survey Customer & Template Q&A Feature (/surveys) (+5 more)

### Community 52 - "public.outlets"
Cohesion: 0.27
Nodes (13): auth.users, public.bundling_cashiers, public.bundling_packages, public.bundling_sales, public.daily_ad_costs, public.is_super_admin(), public.my_outlet_id(), public.outlets (+5 more)

### Community 53 - "public.get_tiktok_monitoring"
Cohesion: 0.15
Nodes (13): base_counts, public.get_tiktok_monitoring(), answer_counts, answers_by_question, groups_agg, other_examples, other_examples_ranked, outlet_agg (+5 more)

### Community 54 - "AdCostsClient.tsx"
Cohesion: 0.17
Nodes (17): AdCostForm(), AdCostsFilter, AdCostsFilterKey, CurrencyInput(), DatePreset, formatNumberInput(), Merchant, onlyDigits() (+9 more)

### Community 55 - "app/layout.tsx"
Cohesion: 0.21
Nodes (7): metadata, plusJakartaSans, viewport, OfflineIndicator(), PwaRegister(), SplashScreen(), ThemeScript()

### Community 56 - "tiktokEmbed.ts"
Cohesion: 0.31
Nodes (11): buildTikTokPlayerUrl(), extractTikTokMediaFromUrl(), isAllowedTikTokHost(), MAX_TIKTOK_URL_LENGTH, parseSafeTikTokUrl(), ResolvedTikTokMedia, resolveTikTokMediaServer(), sanitizeTikTokFetchUrl() (+3 more)

### Community 57 - "public.get_transaction_order_page"
Cohesion: 0.22
Nodes (12): public.get_transaction_order_page(), public.get_transactions_summary(), filtered_tx, grouped, order_count, order_totals, page_meta, paged_orders (+4 more)

### Community 58 - "public.get_survey_report"
Cohesion: 0.15
Nodes (13): public.get_survey_report(), answer_counts, answers_by_question, filtered_responses, groups_agg, other_examples, other_examples_ranked, outlet_agg (+5 more)

### Community 59 - "Administrasi Outlet Module (/outlet-admin)"
Cohesion: 0.17
Nodes (12): Leaflet Map Isolation Pattern, Rajaklana Ops (Outlet Operations), AES-256-GCM Secret Encryption (src/lib/secretCrypto.ts), Rajaklana Ops Tech Stack (Next.js 16, React 19, TypeScript, Tailwind 3.4, Supabase, Vitest, Vercel sin1), MobileFilterToggle & MobileDateSummary (src/components/ui/MobileFilterToggle.tsx), Responsive Layout, lg (1024px) Breakpoint & Leaflet Isolation, Abon Gulung Rajaklana Multi-Outlet Operations Domain, API: POST /api/outlet-admin/reveal-password (+4 more)

### Community 60 - "package.json"
Cohesion: 0.17
Nodes (11): name, overrides, postcss, private, scripts, build, dev, lint (+3 more)

### Community 61 - "ad-costs/actions.ts"
Cohesion: 0.24
Nodes (10): AdCostSchema, cleanPayload(), deleteAdCost(), IdSchema, updateAdCost(), upsertAdCost(), cleanPayload(), createSurveyResponse() (+2 more)

### Community 62 - "formDraft.ts"
Cohesion: 0.30
Nodes (8): clearDraft(), DEFAULT_DRAFT_MAX_AGE_MS, DraftEnvelope, isOrderDraftMeaningful(), isStatementDraftMeaningful(), loadDraft(), resolveStorage(), saveDraft()

### Community 63 - "users/actions.test.ts"
Cohesion: 0.29
Nodes (5): createUserMock, deleteUserMock, requireAdminMock, revalidatePathMock, updateEqMock

### Community 64 - "public.get_transaction_order_page"
Cohesion: 0.24
Nodes (11): public.get_transaction_order_page(), public.get_transactions_summary(), filtered_tx, grouped, order_count, order_totals, paged_orders, public.food_merchants (+3 more)

### Community 65 - "public.get_transaction_order_page"
Cohesion: 0.23
Nodes (12): public.get_transaction_order_page(), public.get_transactions_summary(), filtered_tx, grouped, order_totals, paged_orders, paged_orders_plus_one, params (+4 more)

### Community 66 - "Master Data CRUD Module (/masters/* & Bulk Inline Product Editor)"
Cohesion: 0.25
Nodes (11): API: GET /api/transactions/orders, Database Table: food_merchants, Master Data CRUD Module (/masters/* & Bulk Inline Product Editor), Administrasi Outlet Tables (outlet_profiles, outlet_merchant_accounts), Database Table: outlets, Database Table: product_variants, Database Table: profiles, RPC: public.get_transaction_order_page (+3 more)

### Community 67 - "statements/actions.test.ts"
Cohesion: 0.18
Nodes (9): adminFromMock, createAdminClientMock, createClientMock, fromMock, invalidateMasterTagsMock, requireAdminMock, requireProfileMock, resolveGoogleReviewUrlServerMock (+1 more)

### Community 68 - "transactions/actions.ts"
Cohesion: 0.33
Nodes (10): createOrder(), deleteOrder(), ItemSchema, OrderSchema, updateOrder(), UpdateOrderSchema, splitFeeProportional(), isValidTransactionTimestamp() (+2 more)

### Community 69 - "public.get_transaction_order_page"
Cohesion: 0.18
Nodes (10): public.get_transaction_order_page(), filtered_tx, grouped, order_count, order_totals, paged_orders, public.food_merchants, public.outlets (+2 more)

### Community 70 - "023_tiktok_content_monitoring.sql"
Cohesion: 0.33
Nodes (9): public.tiktok_accounts, public.tiktok_content_logs, public.tiktok_editors, public.outlets, public.profiles, public.set_updated_at, trg_tiktok_accounts_updated_at, trg_tiktok_content_logs_updated_at (+1 more)

### Community 71 - "025_promo_bundling.sql"
Cohesion: 0.29
Nodes (9): public.bundling_cashiers, public.bundling_packages, public.bundling_sales, public.outlets, public.profiles, public.set_updated_at, trg_bundling_cashiers_updated_at, trg_bundling_packages_updated_at (+1 more)

### Community 72 - "public.get_transaction_order_page"
Cohesion: 0.24
Nodes (11): public.get_transaction_order_page(), public.get_transactions_summary(), grouped, order_totals, paged_orders, paged_orders_plus_one, params, public.food_merchants (+3 more)

### Community 73 - "navProgress.ts"
Cohesion: 0.21
Nodes (15): NavProgress(), isSameDestinationUrl(), MAX_PREFETCH_CACHE_ENTRIES, NAV_START_EVENT, NavClickCheckInput, POINTER_PREFETCH_TTL_MS, pointerPrefetchCache, PointerPrefetchCheckInput (+7 more)

### Community 74 - "transactions/export/route.test.ts"
Cohesion: 0.47
Nodes (5): createClientMock, eqMock, getProfileMock, isMock, makeQueryChain()

### Community 75 - "Sidebar.tsx"
Cohesion: 0.40
Nodes (5): ICON_MAP, Sidebar(), SidebarNavLinkContent(), getSidebarGroups(), SIDEBAR_PARAM

### Community 76 - "(app)/layout.tsx"
Cohesion: 0.16
Nodes (9): AppLayout(), dynamic, revalidate, LoginForm(), LogoutButton(), PageTransition(), getCachedPendingStatementsCount(), loadCachedPendingStatementsCount (+1 more)

### Community 77 - "009_surveys.sql"
Cohesion: 0.31
Nodes (8): public.survey_answers, public.survey_questions, public.survey_responses, public.outlets, public.profiles, public.set_updated_at, trg_survey_answers_updated_at, trg_survey_questions_updated_at

### Community 78 - "public.get_revenue_matrix"
Cohesion: 0.22
Nodes (8): public.get_revenue_matrix(), filtered_tx, merchant_groups, outlet_merchant_agg, outlet_merchant_time, public.food_merchants, public.outlets, public.transactions

### Community 79 - "031_outlet_administration.sql"
Cohesion: 0.28
Nodes (8): public.outlet_merchant_accounts, public.outlet_profiles, public.food_merchants, public.outlets, public.profiles, public.set_updated_at, trg_outlet_merchant_accounts_updated_at, trg_outlet_profiles_updated_at

### Community 80 - "Laporan Matriks Omset Harian (Crosstab Pivot)"
Cohesion: 0.36
Nodes (8): URL-First Filter Convention (Matrix window.history.replaceState + GET /api/reports/matrix), Master Data Cache Invalidation (invalidateMasterTags), API: GET /api/reports/matrix, Caching & Instant Navigation (staleTimes, routeMemory.ts, mastersCache.ts), Laporan Matriks Omset Harian (Crosstab Pivot), RPC: public.get_revenue_matrix, Core Business Logic Summary (README), Milestone 3: Filter & Navigation UX (Matrix Filter Sync & MobileNavbar Shortcut)

### Community 81 - "evidence/route.test.ts"
Cohesion: 0.40
Nodes (3): createAdminClientMock, createClientMock, getProfileMock

### Community 82 - "auth.test.ts"
Cohesion: 0.25
Nodes (7): createClientMock, eqMock, fromMock, getUserMock, getVerifiedUserIdFromClientMock, maybeSingleMock, selectMock

### Community 83 - "mastersCache.test.ts"
Cohesion: 0.25
Nodes (6): CacheCall, cacheCalls, createAdminClientMock, fromMock, unstableCacheMock, updateTagMock

### Community 85 - "signatures/route.test.ts"
Cohesion: 0.29
Nodes (6): createClientMock, eqMock, fromMock, getProfileMock, maybeSingleMock, selectMock

### Community 86 - "006_product_variant_prices.sql"
Cohesion: 0.29
Nodes (5): public.product_variant_prices, public.food_merchants, public.product_variants, public.set_updated_at, trg_variant_prices_updated_at

### Community 87 - "public.daily_ad_costs"
Cohesion: 0.29
Nodes (6): public.daily_ad_costs, public.food_merchants, public.outlets, public.profiles, public.set_updated_at, trg_ad_costs_updated_at

### Community 88 - "public.get_transactions_summary"
Cohesion: 0.29
Nodes (6): public.get_transactions_summary(), filtered_tx, public.food_merchants, public.outlets, public.product_variants, public.transactions

### Community 89 - "update_schema.js"
Cohesion: 0.29
Nodes (6): dashSql, fs, matrixSql, pageSql, schema, sumSql

### Community 90 - "reveal-password/route.test.ts"
Cohesion: 0.33
Nodes (3): createClientMock, decryptSecretMock, getProfileMock

### Community 91 - "google-review-preview/route.test.ts"
Cohesion: 0.33
Nodes (4): createAdminClientMock, fromMock, getProfileMock, resolveGoogleReviewUrlServerMock

### Community 92 - "middleware.ts"
Cohesion: 0.39
Nodes (4): redirectWithPersistentParams(), updateSession(), config, proxy()

### Community 93 - "public.survey_question_answers"
Cohesion: 0.33
Nodes (5): public.survey_question_answers, public.set_updated_at, public.survey_answers, public.survey_questions, trg_survey_question_answers_updated_at

### Community 94 - "dashboard/export/route.ts"
Cohesion: 0.25
Nodes (11): CellSchema, dynamic, ExportBodySchema, POST(), getProfileMock, MAX_EXCEL_CELL_LENGTH, MAX_EXPORT_HEADERS, MAX_EXPORT_ROWS (+3 more)

### Community 95 - "resolve-embed/route.test.ts"
Cohesion: 0.40
Nodes (3): adminFromMock, getProfileMock, resolveTikTokMediaServerMock

### Community 96 - "createAdminClient"
Cohesion: 0.20
Nodes (15): CreateSchema, createUser(), deleteUser(), IdSchema, UpdateSchema, updateUser(), dynamic, UsersPage() (+7 more)

### Community 97 - "products/actions.test.ts"
Cohesion: 0.40
Nodes (4): createClientMock, invalidateMasterTagsMock, requireAdminMock, revalidatePathMock

### Community 98 - "outlet-admin/actions.test.ts"
Cohesion: 0.40
Nodes (4): createClientMock, encryptSecretMock, requireProfileMock, revalidatePathMock

### Community 99 - "008_user_presence.sql"
Cohesion: 0.40
Nodes (4): public.user_presence, public.profiles, public.set_updated_at, trg_user_presence_updated_at

### Community 100 - "OutletGeofenceMap.tsx"
Cohesion: 0.67
Nodes (3): createOutletPinIcon(), DEFAULT_CENTER, OutletGeofenceMap()

### Community 101 - "022_performance_optimizations.sql"
Cohesion: 0.67
Nodes (3): public.is_super_admin(), public.my_outlet_id(), public.profiles

### Community 111 - "next.config.mjs"
Cohesion: 0.50
Nodes (3): cspDirectives, nextConfig, securityHeaders

### Community 140 - "buildInsights"
Cohesion: 0.40
Nodes (5): attachDashboardInsights(), buildInsights(), emptyDayOfWeekSkeleton(), formatPercent(), dayOfWeekLabel()

### Community 141 - "transactions/actions.test.ts"
Cohesion: 0.40
Nodes (4): createClientMock, fromMock, requireProfileMock, revalidatePathMock

### Community 142 - "matrix/route.test.ts"
Cohesion: 0.50
Nodes (3): createClientMock, getProfileMock, rpcMock

### Community 143 - "useStatementSignatures"
Cohesion: 0.67
Nodes (4): statementSignaturesUrl(), setCachedSignatures(), SIGNATURE_CACHE, useStatementSignatures()

### Community 144 - "useScrollLock"
Cohesion: 0.83
Nodes (3): readCount(), useScrollLock(), writeCount()

## Knowledge Gaps
- **470 isolated node(s):** `cspDirectives`, `securityHeaders`, `nextConfig`, `name`, `version` (+465 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **19 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient` connect `createClient` to `createAdminClient`, `dashboard/page.tsx`, `OutletAdminClient.tsx`, `ProductsClient.tsx`, `auth.ts`, `isValidDateKey`, `transactions/actions.ts`, `statements/actions.ts`, `date.ts`, `user-presence/page.tsx`, `requireProfile`, `SurveysClient.tsx`, `mastersCache.ts`, `statementData.ts`, `Toast.tsx`, `transactions/page.tsx`, `ad-costs/actions.ts`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Why does `cn()` connect `StatementListTab.tsx` to `googleReview.ts`, `OutletAdminClient.tsx`, `MasterTableSkeleton.tsx`, `BundlingInputTab.tsx`, `Sidebar.tsx`, `requireProfile`, `queryString`, `filterPresets.ts`, `tiktokData.ts`, `AdCostsClient.tsx`, `Toast.tsx`, `StatementFormTab.tsx`, `MobileNavbar.tsx`, `SurveysClient.tsx`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **Why does `formatIDR()` connect `BundlingInputTab.tsx` to `ProductsClient.tsx`, `DashboardCharts.tsx`, `date.ts`, `buildInsights`, `DashboardClient.tsx`, `StatementListTab.tsx`, `dashboardData.ts`, `AdCostsClient.tsx`, `TransactionsClient.tsx`?**
  _High betweenness centrality (0.010) - this node is a cross-community bridge._
- **What connects `cspDirectives`, `securityHeaders`, `nextConfig` to the rest of the system?**
  _470 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `OutletAdminClient.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0880503144654088 - nodes in this community are weakly interconnected._
- **Should `MasterTableSkeleton.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07073170731707316 - nodes in this community are weakly interconnected._
- **Should `ProductsClient.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05483405483405483 - nodes in this community are weakly interconnected._