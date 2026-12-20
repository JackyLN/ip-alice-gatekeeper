# Gatekeeper design system

A light analyst workspace with compact tables, a deep teal navigation rail, deliberate typography and a prominent reading area. Use an original wordmark, restrained visual hierarchy and familiar controls. The rendered Hanoi portal informed heading hierarchy, aligned content blocks, visibly active navigation and quieter supporting metadata. Metronic Demo 1 informed the compact sidebar, active states and spacing around operational controls. Alice informed the teal and pink palette. Use original compositions and assets. [Alice](https://alice.io/) · [Hanoi portal](https://demo.congdoan.xinivia.xyz/) · [Metronic Demo 1](https://keenthemes.com/metronic/tailwind/demo1/)

## Tokens

| Role | Value |
| --- | --- |
| Typeface | Inter with system sans fallback. Use tabular figures for IDs and metrics. |
| Type scale | 12/16 secondary metadata, 14/20 controls and tables, 16/26 posting copy, 20/28 section title, 29–40 px workspace page title. |
| Spacing and radius | 4, 8, 12, 16, 24, 32, 48 px spacing. 6 px controls and 8 px panels. |
| Canvas and surfaces | `#F3F7F8` canvas, `#FFFFFF` surfaces, `#D7E3E6` separators. |
| Brand | `#108496` teal accent, `#E686B4` pink accent, `#12343F` navigation rail. |
| Text and controls | `#172C33` main text, `#4C5E65` secondary text, `#086575` primary action, `#087A8D` focus outline, `#64748B` visible control border where needed. |
| Allowed | `#065F46` on `#D1FAE5` with “Allowed”. |
| Violating | `#991B1B` on `#FEE2E2` with “Violating”. |
| Needs review | `#92400E` on `#FEF3C7` with “Needs review”. |
| Processing | `#1E40AF` on `#DBEAFE` with “Processing”. |
| Technical failure | `#6B21A8` on `#F3E8FF` with “Processing failed” and an error icon. |

## Components and layout

- Use a collapsible navigation rail with active state and skip link. Ship Postings, Policies and Evaluation as their corresponding journeys become functional. Give Review Queue a dedicated route over the same server-side posting search. Use Processing Jobs for durable job and submission progress.
- Use 44 px target table rows, sticky column headings where the scroll region supports them, URL-backed filters, labels for search and selection, a clear-all action and explicit batch scope. Keep job title, status and controls visible at narrower widths.
- Keep posting detail in two columns on desktop. Place section names and verified quote links in the decision panel. Link a quote to its labeled occurrence in the reading area, scroll it into view, and make keyboard focus apparent. Keep the original text readable without highlighting. Stack the panel and reading area on smaller widths with jump links.
- Use explicit form labels, helper and error text associated with inputs, text buttons for primary actions and accessible names for icon-only controls. Present a section-based draft editor and a diff before publishing. Announce success and place focus on the new version heading or relevant error.
- Show metrics with sample size and provenance. A confusion matrix should work as a native table. Charts require text or tabular equivalents. Use contextual empty, loading, error and permission states, with a retry action where it can recover.
- From 768 px, keep the navigation rail in view and scroll the right workspace independently. Let the rail scroll when the viewport is too short for its links. At tablet widths, collapse the rail and prioritize primary table columns. At 1024 px use a split investigation layout where room permits. Check 375, 768, 1280 and 1440 px widths. Support keyboard-only workflows, visible focus, reduced motion, 200% zoom, and WCAG 2.2 AA contrast and target sizing. Validate with automated and manual checks.

The workspace uses the established Inter typeface, deep teal navigation, semantic text badges and native form controls. Use a modal dialog for submission, backfill and publication confirmation. On narrow screens the navigation folds behind a labeled menu, dense tables scroll within their panels, and the decision panel precedes posting text.

## Phase 6 workspace conventions

Group the rail by workspace, analysis and operations, and resources. Use the same shell on every analyst page, with the execution mode and a text-labeled account control in the header. Evaluation uses URL-addressable section links so the browser handles history and keyboard navigation. Put official outcomes first, keep replay provenance beside each strategy, and put definitions and freeze metadata in a separate methodology view. Use native tables in focusable scroll regions for wide comparisons. Pair color distribution bars with labeled counts.

Show active-policy classification counts and persisted processing states separately from live worker usage. Label unavailable measures and keep offline evaluation costs out of the operational dashboard. On investigation pages place the decision, rationale, cited rules and exact evidence before collapsed execution provenance. In policy comparison, show changed sections first while retaining unchanged context. Reference documentation from its repository Markdown source.

## Workspace hierarchy

The deep teal rail uses a pink inset to identify the current view. Cool neutral surfaces keep the operational tables distinct from navigation. Overview gives active-policy coverage the primary position and makes posting, review, and job counts direct links. Evaluation shows the official headline metrics before configuration details. Matrix cells use the same outcome meanings as badges and retain their column labels. Evidence keeps its amber highlight and verified source offsets.

## Public documentation

Keep the public guide readable in an article-width column with a persistent topic list on desktop and wrapped topic links on mobile. Use semantic Markdown for headings, ordered steps and reference tables. Publish reviewed content from the documentation catalog. The public guide can describe authenticated operations and link to the analyst workspace.
