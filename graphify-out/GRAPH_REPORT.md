# Graph Report - .  (2026-12-27)

## Corpus Check
- 230 files · ~184,363 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2056 nodes · 4649 edges · 140 communities (121 shown, 19 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 33 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Statement Google Review Verification
- Outlet Admin & Geofence Map
- Loading Skeletons & Transitions
- Product Catalog & Bulk Pricing
- Dashboard Export & Secret Vault API
- SQL Migration 015 Company Expense
- SQL Migration 014 Fake Order Flag
- Promo Bundling UI & Data
- SQL Dashboard Summary RPC
- SQL Dashboard Orders Aggregation
- User Presence Heartbeat API
- SQL Dashboard Range Metrics
- Dashboard Client & Charts
- SQL Migration 018 Summary Fix
- TikTok Content Server Actions
- SQL Migration 013 Merchant Increases
- TikTok Monitoring & Recent Feed
- SQL Migration 011 Dashboard RPC
- TikTok Monitoring & Recent Feed
- Dashboard Analytics Builder
- Master Data Pages & Cache
- Merchants & Outlets Server Actions
- TypeScript Configuration
- Survey Master Server Actions
- Transactions Client & Order Forms
- Module: AdCostsClient
- Ad Costs & Bundling Actions
- Transactions Server Page & Query
- App Layout & Authentication
- Customer Surveys & Reports
- Package Dev Dependencies
- App Layout & Authentication
- Package Runtime Dependencies
- Module: dashboardData
- Module: AGENTS
- Design System & Agent Rules
- Module: manifest
- Transactions Export & Orders API
- Module: DashboardCharts
- Product Statements Server Actions
- Merchants & Outlets UI & Dates
- Module: schema
- Backend Security & API Specs
- Module: metrics array
- App Layout & Authentication
- Supabase JWKS Auth Verification
- Module: schema
- Statement Filters & SPV Profiles
- Customer Surveys & Reports
- Design System & Agent Rules
- Module: schema
- Design System & Agent Rules
- Module: auth.users
- Module: base counts
- Module: AdCostsClient
- Module: layout
- Module: route
- Module: 012 transactions summary rpc
- Module: 022 performance optimizations
- Design System & Agent Rules
- Module: package
- Ad Costs & Bundling Actions
- Module: TransactionsClient
- Module: MerchantBadge
- Module: 016 add is fake filter
- Module: 022 performance optimizations
- Backend Security & API Specs
- Module: actions.test
- Ad Costs & Bundling Actions
- Module: 020 add hpp transaction orders
- Module: 023 tiktok content monitoring
- Module: 025 promo bundling
- Module: 027 perf and security hardening
- App Layout & Authentication
- Transactions Export & Orders API
- Module: SurveyPieChart
- App Layout & Authentication
- Module: 009 surveys
- Module: 021 add daily matrix
- Module: 031 outlet administration
- Backend Security & API Specs
- Transactions Export & Orders API
- Module: auth.test
- Module: mastersCache.test
- App Layout & Authentication
- Module: route.test
- Module: 006 product variant prices
- Module: 007 daily ad costs
- Module: 019 add hpp transactions summary
- Module: update schema
- Module: route.test
- Module: route.test
- Supabase JWKS Auth Verification
- Module: 010 survey question answers
- Dashboard Export & Secret Vault API
- Module: route.test
- Merchants & Outlets Server Actions
- Module: actions.test
- Module: actions.test
- Module: 008 user presence
- Module: OutletGeofenceMap
- Module: 022 performance optimizations
- Module: sw
- Module: vercel
- Backend Security & API Specs
- Module: package
- Module: package
- Module: package
- Module: next.config
- Module: next env.d
- Module: package
- Module: package
- Module: package
- Module: tailwind.config
- Module: public.bundling cashiers
- Module: public.product statements
- Module: public.tiktok accounts
- Module: public.tiktok content logs
- Module: public.transactions
- Module: public.food merchants
- Module: public.transactions

## God Nodes (most connected - your core abstractions)
1. `createClient` - 123 edges
2. `requireProfile()` - 68 edges
3. `cn()` - 67 edges
4. `requireAdmin()` - 52 edges
5. `todayWIBKey()` - 46 edges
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

## Communities (140 total, 19 thin omitted)

### Community 0 - "Statement Google Review Verification"
Cohesion: 0.05
Nodes (98): POST(), PreviewBodySchema, resolveStatementGoogleReview(), GoogleReviewCard(), GoogleReviewDuplicate, GoogleReviewInputSection(), sourceBadgeLabel(), dynamic (+90 more)

### Community 1 - "Outlet Admin & Geofence Map"
Cohesion: 0.05
Nodes (69): MerchantForm(), MerchantsClient(), Row, OutletsClient(), Row, Outlet, Row, UsersClient() (+61 more)

### Community 2 - "Loading Skeletons & Transitions"
Cohesion: 0.06
Nodes (21): MATRIX_CLIENT_CACHE, MatrixClient(), readMatrixCache(), writeMatrixCache(), computeMatrixRange(), dateKeyToNoonUTC(), MerchantGroup, MetricType (+13 more)

### Community 3 - "Product Catalog & Bulk Pricing"
Cohesion: 0.11
Nodes (49): applyBulkAdjustmentToPriceEdits(), buildBulkAdjustmentPreview(), buildBulkSavePayload(), buildSavedPriceMap(), BulkAdjustmentPreviewRow, BulkPriceMode, BulkPriceRounding, BulkPriceSource (+41 more)

### Community 4 - "Dashboard Export & Secret Vault API"
Cohesion: 0.11
Nodes (33): POST(), RequestSchema, GET(), UuidSchema, ALLOWED_MIME_EXT, ensureBucketExists(), POST(), UuidSchema (+25 more)

### Community 5 - "SQL Migration 015 Company Expense"
Cohesion: 0.06
Nodes (42): public.get_dashboard_summary(), public.get_transaction_order_page(), public.get_transactions_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals (+34 more)

### Community 6 - "SQL Migration 014 Fake Order Flag"
Cohesion: 0.06
Nodes (41): public.get_dashboard_summary(), public.get_transaction_order_page(), public.get_transactions_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals (+33 more)

### Community 7 - "Promo Bundling UI & Data"
Cohesion: 0.11
Nodes (33): Option, TABS, BundlingCashier, BundlingCashierReportRow, BundlingDatePreset, BundlingFilter, BundlingOutletReportRow, BundlingPackage (+25 more)

### Community 8 - "SQL Dashboard Summary RPC"
Cohesion: 0.05
Nodes (38): public.get_dashboard_summary(), comparison_rows, current_ad, current_range_tx, current_totals, current_tx, current_tx_totals, daily (+30 more)

### Community 9 - "SQL Dashboard Orders Aggregation"
Cohesion: 0.05
Nodes (37): current_orders, public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx_totals, daily, daily_ad (+29 more)

### Community 10 - "User Presence Heartbeat API"
Cohesion: 0.10
Nodes (30): clean(), getClientIp(), getLocation(), lastHeartbeatByUser, POST(), pruneHeartbeatCache(), readBody(), deviceText() (+22 more)

### Community 11 - "SQL Dashboard Range Metrics"
Cohesion: 0.05
Nodes (37): public.get_dashboard_summary(), comparison_rows, current_ad, current_range_tx, current_totals, current_tx, current_tx_totals, daily (+29 more)

### Community 12 - "Dashboard Client & Charts"
Cohesion: 0.07
Nodes (27): buildTransactionUrl(), ComparisonCard(), DashboardClient(), DashboardFilter, DashboardFilterKey, DashboardTab, DatePreset, DayOfWeekTab (+19 more)

### Community 13 - "SQL Migration 018 Summary Fix"
Cohesion: 0.06
Nodes (35): public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals, daily, daily_ad (+27 more)

### Community 14 - "TikTok Content Server Actions"
Cohesion: 0.15
Nodes (30): deleteMerchantAccount(), MatrixPage(), AccountSchema, ContentLogSchema, createTikTokAccount(), createTikTokContentLog(), createTikTokEditor(), deleteTikTokAccount() (+22 more)

### Community 15 - "SQL Migration 013 Merchant Increases"
Cohesion: 0.06
Nodes (33): public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals, daily, daily_ad (+25 more)

### Community 16 - "TikTok Monitoring & Recent Feed"
Cohesion: 0.10
Nodes (30): BundlingClient(), dynamic, normalizeMonitoringRpc(), OutletOption, SP, Option, TABS, TikTokClient() (+22 more)

### Community 17 - "SQL Migration 011 Dashboard RPC"
Cohesion: 0.06
Nodes (32): public.get_dashboard_summary(), comparison_rows, current_ad, current_totals, current_tx, current_tx_totals, daily, daily_ad (+24 more)

### Community 18 - "TikTok Monitoring & Recent Feed"
Cohesion: 0.13
Nodes (26): formatDaysAgoID(), getTikTokAccountHref(), hasActiveTikTokFilter(), EditLogForm(), Option, PresetButton(), TikTokLogsTab(), Option (+18 more)

### Community 19 - "Dashboard Analytics Builder"
Cohesion: 0.13
Nodes (30): attachDashboardInsights(), buildComparison(), buildComparisonRows(), buildDaily(), buildDashboardData(), buildDayOfWeek(), buildDeclines(), buildHourly() (+22 more)

### Community 20 - "Master Data Pages & Cache"
Cohesion: 0.08
Nodes (28): dynamic, MerchantsPage(), dynamic, ProductsPage(), CachedAdminProductRow, CachedMerchantOption, CachedMerchantRow, CachedOutletOption (+20 more)

### Community 21 - "Merchants & Outlets Server Actions"
Cohesion: 0.16
Nodes (27): createMerchant(), deleteMerchant(), parsePayload(), updateMerchant(), createOutlet(), deleteOutlet(), updateOutlet(), BulkPriceSchema (+19 more)

### Community 22 - "TypeScript Configuration"
Cohesion: 0.07
Nodes (28): dom, dom.iterable, esnext, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts (+20 more)

### Community 23 - "Survey Master Server Actions"
Cohesion: 0.14
Nodes (25): AnswerSchema, checkboxValue(), createSurveyAnswer(), createSurveyQuestion(), IdSchema, parseAnswer(), parseQuestion(), QuestionSchema (+17 more)

### Community 24 - "Transactions Client & Order Forms"
Cohesion: 0.11
Nodes (22): CurrencyInput(), EditOrderForm(), feePercent(), formatNumberInput(), formatPercent(), getVariantHint(), Group, Item (+14 more)

### Community 25 - "Module: AdCostsClient"
Cohesion: 0.24
Nodes (23): AdCostsClient(), getBundlingPresetRange(), getStatementPresetRange(), buildSurveyReportData(), getSurveyReportDefaultRange(), getSurveyReportPresetRange(), hasActiveSurveyReportFilter(), isSurveyReportPresetActive() (+15 more)

### Community 26 - "Ad Costs & Bundling Actions"
Cohesion: 0.18
Nodes (22): CashierSchema, createBundlingCashier(), createBundlingPackage(), createBundlingSale(), deleteBundlingCashier(), deleteBundlingPackage(), deleteBundlingSale(), importBundlingCashiers() (+14 more)

### Community 27 - "Transactions Server Page & Query"
Cohesion: 0.14
Nodes (20): dynamic, normalizeNumber(), normalizeOrderPage(), normalizeSummary(), sanitizeSearchTerm(), SP, TransactionsPage(), EMPTY_TRANSACTION_ORDER_PAGE (+12 more)

### Community 28 - "App Layout & Authentication"
Cohesion: 0.20
Nodes (19): ICON_MAP, MobileNavbar(), ICON_MAP, Sidebar(), formatBadgeCount(), getMobileNavConfig(), getSidebarGroups(), isMobilePopupActive() (+11 more)

### Community 29 - "Customer Surveys & Reports"
Cohesion: 0.09
Nodes (20): SurveyReportDatePreset, SurveyReportFilter, SurveyReportTab, Answer, AnswerLink, DatePreset, EmptyState, FilterKey (+12 more)

### Community 30 - "Package Dev Dependencies"
Cohesion: 0.10
Nodes (21): autoprefixer, eslint, eslint-config-next, devDependencies, autoprefixer, eslint, eslint-config-next, postcss (+13 more)

### Community 31 - "App Layout & Authentication"
Cohesion: 0.20
Nodes (16): NavItem(), applyTheme(), readStoredTheme(), ThemeToggle(), redirectWithPersistentParams(), copyPersistentUrlParams(), FILTER_KEYS, FILTER_PREFIX (+8 more)

### Community 32 - "Package Runtime Dependencies"
Cohesion: 0.11
Nodes (19): class-variance-authority, clsx, date-fns, leaflet, dependencies, class-variance-authority, clsx, date-fns (+11 more)

### Community 33 - "Module: dashboardData"
Cohesion: 0.11
Nodes (13): AdCostRow, DashboardData, Merchant, Option, SummaryRow, Variant, DashboardRpcResult, dynamic (+5 more)

### Community 34 - "Module: AGENTS"
Cohesion: 0.12
Nodes (18): Git & Vercel Deploy Policy, Private Schema RLS Helpers (private.is_super_admin, private.my_outlet_id), Supabase Migration Execution Rule, API: POST /api/tiktok/resolve-embed, Authentication, Session Middleware (src/proxy.ts) & API Auth Invariant, Promo Bundling Tables (bundling_packages, bundling_cashiers, bundling_sales), Supabase SQL Migrations 002–031, Berita Acara Tables & Private Bucket (product_statements*, spv_signature_profiles, product-statement-evidence) (+10 more)

### Community 35 - "Design System & Agent Rules"
Cohesion: 0.14
Nodes (18): Centralized Navigation Registration Rule, React Compiler ESLint Rules, Agent 10-Point UI Enforcement Checklist, TDD & Pre-Completion Verification Gate, Clean Minimalist Operational SaaS Philosophy, Concentric Border Radius Scale (rounded-3xl to rounded-full), CSS Color & Surface Tokens (src/app/globals.css), Motion, PageTransition, macOS Popup & Reduced Motion Rules (+10 more)

### Community 36 - "Module: manifest"
Cohesion: 0.11
Nodes (17): background_color, categories, description, dir, display, icons, id, lang (+9 more)

### Community 37 - "Transactions Export & Orders API"
Cohesion: 0.24
Nodes (16): GET(), boundedInteger(), GET(), sanitizeSearchTerm(), BundlingPage(), DashboardPage(), normalizeReportRpc(), StatementsPage() (+8 more)

### Community 38 - "Module: DashboardCharts"
Cohesion: 0.12
Nodes (15): DASHBOARD_CHART_MARGIN, DASHBOARD_TOOLTIP_CONTENT_STYLE, DASHBOARD_TOOLTIP_ITEM_STYLE, DASHBOARD_TOOLTIP_LABEL_STYLE, DashboardTooltipItem, DashboardTooltipValueFormatter, DAY_OF_WEEK_COLORS, DayOfWeekTab (+7 more)

### Community 39 - "Product Statements Server Actions"
Cohesion: 0.21
Nodes (17): ApproveInputSchema, approveProductStatement(), createProductStatement(), deleteSpvSignatureProfile(), GoogleReviewSnapshotSchema, ItemInputSchema, RejectInputSchema, rejectProductStatement() (+9 more)

### Community 40 - "Merchants & Outlets UI & Dates"
Cohesion: 0.15
Nodes (16): addDaysToDateKey(), dateKeyToUTCDate(), DAY_OF_WEEK_LABELS, inclusiveDaysBetween(), previousPeriodForRange(), TRANSACTION_MAX_YEAR, TRANSACTION_MIN_YEAR, WEEKDAY_MAP (+8 more)

### Community 41 - "Module: schema"
Cohesion: 0.19
Nodes (14): public.set_updated_at, trg_ad_costs_updated_at, trg_bundling_cashiers_updated_at, trg_bundling_packages_updated_at, trg_bundling_sales_updated_at, trg_survey_answers_updated_at, trg_survey_question_answers_updated_at, trg_survey_questions_updated_at (+6 more)

### Community 42 - "Backend Security & API Specs"
Cohesion: 0.16
Nodes (17): API Route Auth Invariant (src/proxy.test.ts), API: POST /api/dashboard/export (.xlsx), API: GET /api/dashboard/transactions, API: POST /api/product-statements/evidence, API: GET /api/product-statements/evidence/[photoId], API: POST /api/product-statements/google-review-preview, API: GET /api/product-statements/[id]/signatures, Biaya Iklan Harian Feature (/ad-costs) (+9 more)

### Community 43 - "Module: metrics array"
Cohesion: 0.12
Nodes (16): metrics_array, public.get_dashboard_summary(), current_ad, current_totals, current_tx, current_tx_totals, fake_totals, fake_tx (+8 more)

### Community 44 - "App Layout & Authentication"
Cohesion: 0.26
Nodes (13): RouteMemoryTracker(), clearRouteMemory(), getRememberedHref(), hydrateFromStorage(), KNOWN_MENU_ROUTES, listeners, memoryCache, normalizeRouteBase() (+5 more)

### Community 45 - "Supabase JWKS Auth Verification"
Cohesion: 0.19
Nodes (14): CachedJwksEntry, ClaimsAuthClient, createTimeoutSignal(), extractUserId(), fetchJwksFromSupabase(), getCachedJwks(), getJwksEndpointUrl(), getVerifiedUserIdFromClient() (+6 more)

### Community 46 - "Module: schema"
Cohesion: 0.19
Nodes (16): public.food_merchants, public.get_revenue_matrix(), public.get_transaction_order_page(), public.get_transactions_summary(), public.product_variant_prices, public.product_variants, public.transactions, filtered_tx (+8 more)

### Community 47 - "Statement Filters & SPV Profiles"
Cohesion: 0.24
Nodes (10): KpiCard(), PresetButton(), StatementReportTab(), Combobox(), ComboOption, MobileDateSummary(), MobileFilterToggle(), cn() (+2 more)

### Community 48 - "Customer Surveys & Reports"
Cohesion: 0.14
Nodes (14): dynamic, EMPTY_REPORT_DATA, fetchAll(), formatLoadError(), LoadResult, normalizeRpcReport(), QueryBuilder, QueryError (+6 more)

### Community 49 - "Design System & Agent Rules"
Cohesion: 0.27
Nodes (14): Component & UI Conventions (Single H1 text-xl sm:text-2xl, Modal, useScrollLock, Empty/Error, Skeleton, Toast), ConfirmDialog Component (src/components/ui/ConfirmDialog.tsx), DESIGN_SYSTEM.md (Rajaklana Ops Design System), EmptyState Component (src/components/ui/EmptyState.tsx), ErrorState Component (src/components/ui/ErrorState.tsx), Modal Component (src/components/ui/Modal.tsx), Skeleton Loading Components (Skeleton, SkeletonRows, MasterTableSkeleton), Toast Notification System (src/components/Toast.tsx) (+6 more)

### Community 50 - "Module: schema"
Cohesion: 0.18
Nodes (14): public.get_survey_report(), public.survey_answers, public.survey_question_answers, public.survey_questions, public.survey_responses, answer_counts, answers_by_question, filtered_responses (+6 more)

### Community 51 - "Design System & Agent Rules"
Cohesion: 0.27
Nodes (13): agent.md (Legacy AI Agent Instructions — Backward Compatible), AGENTS.md (Rajaklana Ops Agent Guide), .env.local Protection Rule, Graphify Knowledge Graph Workflow, .agents/rules/design-system.md (Design System Rule), DOCUMENTATION.md (Rajaklana Ops Application Documentation), RPC: public.get_survey_report, Survey Customer & Template Q&A Feature (/surveys) (+5 more)

### Community 52 - "Module: auth.users"
Cohesion: 0.27
Nodes (13): auth.users, public.bundling_cashiers, public.bundling_packages, public.bundling_sales, public.daily_ad_costs, public.is_super_admin(), public.my_outlet_id(), public.outlets (+5 more)

### Community 53 - "Module: base counts"
Cohesion: 0.15
Nodes (13): base_counts, public.get_tiktok_monitoring(), answer_counts, answers_by_question, groups_agg, other_examples, other_examples_ranked, outlet_agg (+5 more)

### Community 54 - "Module: AdCostsClient"
Cohesion: 0.22
Nodes (11): AdCostForm(), AdCostsFilter, AdCostsFilterKey, CurrencyInput(), DatePreset, formatNumberInput(), Merchant, onlyDigits() (+3 more)

### Community 55 - "Module: layout"
Cohesion: 0.21
Nodes (7): metadata, plusJakartaSans, viewport, OfflineIndicator(), PwaRegister(), SplashScreen(), ThemeScript()

### Community 56 - "Module: route"
Cohesion: 0.31
Nodes (11): buildTikTokPlayerUrl(), extractTikTokMediaFromUrl(), isAllowedTikTokHost(), MAX_TIKTOK_URL_LENGTH, parseSafeTikTokUrl(), ResolvedTikTokMedia, resolveTikTokMediaServer(), sanitizeTikTokFetchUrl() (+3 more)

### Community 57 - "Module: 012 transactions summary rpc"
Cohesion: 0.22
Nodes (12): public.get_transaction_order_page(), public.get_transactions_summary(), filtered_tx, grouped, order_count, order_totals, page_meta, paged_orders (+4 more)

### Community 58 - "Module: 022 performance optimizations"
Cohesion: 0.15
Nodes (13): public.get_survey_report(), answer_counts, answers_by_question, filtered_responses, groups_agg, other_examples, other_examples_ranked, outlet_agg (+5 more)

### Community 59 - "Design System & Agent Rules"
Cohesion: 0.17
Nodes (12): Leaflet Map Isolation Pattern, Rajaklana Ops (Outlet Operations), AES-256-GCM Secret Encryption (src/lib/secretCrypto.ts), Rajaklana Ops Tech Stack (Next.js 16, React 19, TypeScript, Tailwind 3.4, Supabase, Vitest, Vercel sin1), MobileFilterToggle & MobileDateSummary (src/components/ui/MobileFilterToggle.tsx), Responsive Layout, lg (1024px) Breakpoint & Leaflet Isolation, Abon Gulung Rajaklana Multi-Outlet Operations Domain, API: POST /api/outlet-admin/reveal-password (+4 more)

### Community 60 - "Module: package"
Cohesion: 0.17
Nodes (11): name, overrides, postcss, private, scripts, build, dev, lint (+3 more)

### Community 61 - "Ad Costs & Bundling Actions"
Cohesion: 0.24
Nodes (10): AdCostSchema, cleanPayload(), deleteAdCost(), IdSchema, updateAdCost(), upsertAdCost(), cleanPayload(), createSurveyResponse() (+2 more)

### Community 62 - "Module: TransactionsClient"
Cohesion: 0.33
Nodes (8): CreateOrderForm(), clearDraft(), DEFAULT_DRAFT_MAX_AGE_MS, DraftEnvelope, isOrderDraftMeaningful(), loadDraft(), resolveStorage(), saveDraft()

### Community 63 - "Module: MerchantBadge"
Cohesion: 0.27
Nodes (10): MerchantBadge(), MerchantDot(), FALLBACK_PALETTE, getMerchantTheme(), hashIdx(), hexToRgb(), MerchantTheme, pickFg() (+2 more)

### Community 64 - "Module: 016 add is fake filter"
Cohesion: 0.24
Nodes (11): public.get_transaction_order_page(), public.get_transactions_summary(), filtered_tx, grouped, order_count, order_totals, paged_orders, public.food_merchants (+3 more)

### Community 65 - "Module: 022 performance optimizations"
Cohesion: 0.23
Nodes (12): public.get_transaction_order_page(), public.get_transactions_summary(), filtered_tx, grouped, order_totals, paged_orders, paged_orders_plus_one, params (+4 more)

### Community 66 - "Backend Security & API Specs"
Cohesion: 0.25
Nodes (11): API: GET /api/transactions/orders, Database Table: food_merchants, Master Data CRUD Module (/masters/* & Bulk Inline Product Editor), Administrasi Outlet Tables (outlet_profiles, outlet_merchant_accounts), Database Table: outlets, Database Table: product_variants, Database Table: profiles, RPC: public.get_transaction_order_page (+3 more)

### Community 67 - "Module: actions.test"
Cohesion: 0.18
Nodes (9): adminFromMock, createAdminClientMock, createClientMock, fromMock, invalidateMasterTagsMock, requireAdminMock, requireProfileMock, resolveGoogleReviewUrlServerMock (+1 more)

### Community 68 - "Ad Costs & Bundling Actions"
Cohesion: 0.33
Nodes (10): createOrder(), deleteOrder(), ItemSchema, OrderSchema, splitFeeProportional(), updateOrder(), UpdateOrderSchema, isValidTransactionTimestamp() (+2 more)

### Community 69 - "Module: 020 add hpp transaction orders"
Cohesion: 0.18
Nodes (10): public.get_transaction_order_page(), filtered_tx, grouped, order_count, order_totals, paged_orders, public.food_merchants, public.outlets (+2 more)

### Community 70 - "Module: 023 tiktok content monitoring"
Cohesion: 0.33
Nodes (9): public.tiktok_accounts, public.tiktok_content_logs, public.tiktok_editors, public.outlets, public.profiles, public.set_updated_at, trg_tiktok_accounts_updated_at, trg_tiktok_content_logs_updated_at (+1 more)

### Community 71 - "Module: 025 promo bundling"
Cohesion: 0.29
Nodes (9): public.bundling_cashiers, public.bundling_packages, public.bundling_sales, public.outlets, public.profiles, public.set_updated_at, trg_bundling_cashiers_updated_at, trg_bundling_packages_updated_at (+1 more)

### Community 72 - "Module: 027 perf and security hardening"
Cohesion: 0.24
Nodes (11): public.get_transaction_order_page(), public.get_transactions_summary(), grouped, order_totals, paged_orders, paged_orders_plus_one, params, public.food_merchants (+3 more)

### Community 73 - "App Layout & Authentication"
Cohesion: 0.27
Nodes (7): AppLayout(), dynamic, revalidate, NavProgress(), PageTransition(), getCachedPendingStatementsCount(), loadCachedPendingStatementsCount

### Community 74 - "Transactions Export & Orders API"
Cohesion: 0.31
Nodes (6): applyDataRowBorder(), dynamic, GET(), sanitizeSearchTerm(), THIN_CELL_BORDER, getCachedPublicProducts()

### Community 75 - "Module: SurveyPieChart"
Cohesion: 0.25
Nodes (8): formatPercent(), renderSurveyPieLabel(), SurveyPieChart, SurveyPieDatum, SurveyPieLabelProps, SurveyPieTooltip, SURVEY_CHART_COLORS, SurveyReportGroup

### Community 76 - "App Layout & Authentication"
Cohesion: 0.31
Nodes (3): LoginForm(), LogoutButton(), createClient()

### Community 77 - "Module: 009 surveys"
Cohesion: 0.31
Nodes (8): public.survey_answers, public.survey_questions, public.survey_responses, public.outlets, public.profiles, public.set_updated_at, trg_survey_answers_updated_at, trg_survey_questions_updated_at

### Community 78 - "Module: 021 add daily matrix"
Cohesion: 0.22
Nodes (8): public.get_revenue_matrix(), filtered_tx, merchant_groups, outlet_merchant_agg, outlet_merchant_time, public.food_merchants, public.outlets, public.transactions

### Community 79 - "Module: 031 outlet administration"
Cohesion: 0.28
Nodes (8): public.outlet_merchant_accounts, public.outlet_profiles, public.food_merchants, public.outlets, public.profiles, public.set_updated_at, trg_outlet_merchant_accounts_updated_at, trg_outlet_profiles_updated_at

### Community 80 - "Backend Security & API Specs"
Cohesion: 0.36
Nodes (8): URL-First Filter Convention (Matrix window.history.replaceState + GET /api/reports/matrix), Master Data Cache Invalidation (invalidateMasterTags), API: GET /api/reports/matrix, Caching & Instant Navigation (staleTimes, routeMemory.ts, mastersCache.ts), Laporan Matriks Omset Harian (Crosstab Pivot), RPC: public.get_revenue_matrix, Core Business Logic Summary (README), Milestone 3: Filter & Navigation UX (Matrix Filter Sync & MobileNavbar Shortcut)

### Community 81 - "Transactions Export & Orders API"
Cohesion: 0.36
Nodes (7): AdCostsPage(), dynamic, SP, OutletAdminPage(), filterOutletsForProfile(), getCachedMerchantOptions(), getCachedOutletsForProfile()

### Community 82 - "Module: auth.test"
Cohesion: 0.25
Nodes (7): createClientMock, eqMock, fromMock, getUserMock, getVerifiedUserIdFromClientMock, maybeSingleMock, selectMock

### Community 83 - "Module: mastersCache.test"
Cohesion: 0.25
Nodes (6): CacheCall, cacheCalls, createAdminClientMock, fromMock, unstableCacheMock, updateTagMock

### Community 84 - "App Layout & Authentication"
Cohesion: 0.43
Nodes (6): clearModalStack(), getModalStackSize(), isTopModal(), modalStack, popModal(), pushModal()

### Community 85 - "Module: route.test"
Cohesion: 0.29
Nodes (6): createClientMock, eqMock, fromMock, getProfileMock, maybeSingleMock, selectMock

### Community 86 - "Module: 006 product variant prices"
Cohesion: 0.29
Nodes (5): public.product_variant_prices, public.food_merchants, public.product_variants, public.set_updated_at, trg_variant_prices_updated_at

### Community 87 - "Module: 007 daily ad costs"
Cohesion: 0.29
Nodes (6): public.daily_ad_costs, public.food_merchants, public.outlets, public.profiles, public.set_updated_at, trg_ad_costs_updated_at

### Community 88 - "Module: 019 add hpp transactions summary"
Cohesion: 0.29
Nodes (6): public.get_transactions_summary(), filtered_tx, public.food_merchants, public.outlets, public.product_variants, public.transactions

### Community 89 - "Module: update schema"
Cohesion: 0.29
Nodes (6): dashSql, fs, matrixSql, pageSql, schema, sumSql

### Community 90 - "Module: route.test"
Cohesion: 0.33
Nodes (3): createClientMock, decryptSecretMock, getProfileMock

### Community 91 - "Module: route.test"
Cohesion: 0.33
Nodes (4): createAdminClientMock, fromMock, getProfileMock, resolveGoogleReviewUrlServerMock

### Community 92 - "Supabase JWKS Auth Verification"
Cohesion: 0.47
Nodes (3): updateSession(), config, proxy()

### Community 93 - "Module: 010 survey question answers"
Cohesion: 0.33
Nodes (5): public.survey_question_answers, public.set_updated_at, public.survey_answers, public.survey_questions, trg_survey_question_answers_updated_at

### Community 94 - "Dashboard Export & Secret Vault API"
Cohesion: 0.50
Nodes (4): dynamic, ExportRow, POST(), safeString()

### Community 95 - "Module: route.test"
Cohesion: 0.40
Nodes (3): adminFromMock, getProfileMock, resolveTikTokMediaServerMock

### Community 96 - "Merchants & Outlets Server Actions"
Cohesion: 0.50
Nodes (4): dynamic, OutletsPage(), TikTokPage(), getCachedOutlets()

### Community 97 - "Module: actions.test"
Cohesion: 0.40
Nodes (4): createClientMock, invalidateMasterTagsMock, requireAdminMock, revalidatePathMock

### Community 98 - "Module: actions.test"
Cohesion: 0.40
Nodes (4): createClientMock, encryptSecretMock, requireProfileMock, revalidatePathMock

### Community 99 - "Module: 008 user presence"
Cohesion: 0.40
Nodes (4): public.user_presence, public.profiles, public.set_updated_at, trg_user_presence_updated_at

### Community 100 - "Module: OutletGeofenceMap"
Cohesion: 0.67
Nodes (3): createOutletPinIcon(), DEFAULT_CENTER, OutletGeofenceMap()

### Community 101 - "Module: 022 performance optimizations"
Cohesion: 0.67
Nodes (3): public.is_super_admin(), public.my_outlet_id(), public.profiles

## Knowledge Gaps
- **442 isolated node(s):** `nextConfig`, `name`, `version`, `private`, `dev` (+437 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **19 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient` connect `Dashboard Export & Secret Vault API` to `Statement Google Review Verification`, `Outlet Admin & Geofence Map`, `Loading Skeletons & Transitions`, `Promo Bundling UI & Data`, `User Presence Heartbeat API`, `TikTok Content Server Actions`, `TikTok Monitoring & Recent Feed`, `Merchants & Outlets Server Actions`, `Survey Master Server Actions`, `Ad Costs & Bundling Actions`, `Transactions Server Page & Query`, `Module: dashboardData`, `Transactions Export & Orders API`, `Product Statements Server Actions`, `Customer Surveys & Reports`, `Ad Costs & Bundling Actions`, `Ad Costs & Bundling Actions`, `Transactions Export & Orders API`, `Transactions Export & Orders API`, `Merchants & Outlets Server Actions`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Why does `cn()` connect `Statement Filters & SPV Profiles` to `Statement Google Review Verification`, `Outlet Admin & Geofence Map`, `Loading Skeletons & Transitions`, `Promo Bundling UI & Data`, `Dashboard Client & Charts`, `TikTok Content Server Actions`, `TikTok Monitoring & Recent Feed`, `TikTok Monitoring & Recent Feed`, `Module: AdCostsClient`, `Survey Master Server Actions`, `Transactions Client & Order Forms`, `Module: AdCostsClient`, `Ad Costs & Bundling Actions`, `App Layout & Authentication`, `Customer Surveys & Reports`, `App Layout & Authentication`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Why does `formatIDR()` connect `Promo Bundling UI & Data` to `Statement Google Review Verification`, `Loading Skeletons & Transitions`, `Product Catalog & Bulk Pricing`, `Module: DashboardCharts`, `Merchants & Outlets UI & Dates`, `Dashboard Client & Charts`, `Statement Filters & SPV Profiles`, `Dashboard Analytics Builder`, `Module: AdCostsClient`, `Transactions Client & Order Forms`, `Module: AdCostsClient`, `Ad Costs & Bundling Actions`, `Module: TransactionsClient`?**
  _High betweenness centrality (0.011) - this node is a cross-community bridge._
- **What connects `nextConfig`, `name`, `version` to the rest of the system?**
  _442 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Statement Google Review Verification` be split into smaller, more focused modules?**
  _Cohesion score 0.050614250614250615 - nodes in this community are weakly interconnected._
- **Should `Outlet Admin & Geofence Map` be split into smaller, more focused modules?**
  _Cohesion score 0.05389876880984952 - nodes in this community are weakly interconnected._
- **Should `Loading Skeletons & Transitions` be split into smaller, more focused modules?**
  _Cohesion score 0.05573770491803279 - nodes in this community are weakly interconnected._