# Agent instructions

## Circles UI/UX Standards

For any UI/UX or frontend design task:

- Read [the Circles UI/UX Design Guide](docs/ui-ux-design-guide.md) before beginning.
- Review the relevant [visual references](docs/references/ui-ux/) linked in the guide. Treat them as design concepts; follow the guide's notes about superseded layouts.
- Inspect existing components, production theme tokens, typography, and layout patterns before introducing new ones. The guide establishes design direction; verify implementation details against the current code. Do not blindly add colors, fonts, components, or dependencies.
- Prioritize functional navigation and clear visual hierarchy. Keep each route coherent and its primary action easy to find.
- Maintain consistent styling across the application by reusing the established shell, semantic tokens, controls, spacing, and icon patterns.
- Separate independent workflows into dedicated tabs when appropriate; preserve deep links, refresh behavior, browser navigation, and accessible tab interactions.
- Avoid generic AI-generated aesthetics, excessive cards, and unnecessary decorative elements.
- Preserve existing functionality, permissions, and business logic. A visual reference or proposed workflow is not authorization to change feature behavior or access rules.
- Validate desktop and mobile layouts, including narrow screens, long content, keyboard navigation, relevant loading/empty/error states, and permission-dependent states. Use the guide's responsive QA targets.
- Follow the [redesign checklist](docs/ui-ux-design-guide.md#7-redesign-checklist), including reference comparison, recording deviations and reasons, and product-owner review before merging.

The design standard itself does not authorize redesigning application screens. Make application changes only within the requested task's scope.
