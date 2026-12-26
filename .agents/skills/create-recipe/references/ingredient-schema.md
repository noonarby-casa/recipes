# Ingredient Schema, Validation & Shortcodes Reference

Detailed front matter, ingredient, and shortcode constraints enforced by
[recipeValidationPipeline.ts](../../../../themes/cookpot/assets/js/pipelines/recipeValidationPipeline.ts),
[types.ts](../../../../themes/cookpot/assets/js/types.ts), and
[single.html](../../../../themes/cookpot/layouts/single.html).

## Front Matter Fields

- **`date`:** Local ISO 8601 timestamp with timezone offset
  (`YYYY-MM-DDTHH:MM:SS±HH:MM`, e.g., from `date --iso-8601=seconds`).
- **`draft`:** Omit `draft` (do not copy `draft = true` from
  [default.md](../../../../themes/cookpot/archetypes/default.md)) so the recipe
  publishes.
- **`times`:** Array of `{ time = "<duration>", step = "<label>" }` objects
  (e.g., `"prep"`, `"cook"`, `"chill"`). Templates title-case `step` and
  abbreviate `min`/`hours`/`seconds` on cards to `m`/`h`/`s`.
- **`tags`:** Include at least one primary category (`"breakfast"`, `"lunch"`,
  `"dinner"`, `"dessert"`, `"vegetarian"`, `"vegan"`) plus specific descriptive
  tags.

## `ingredients` (`IngredientInput`) Constraints

Mapped to `IngredientInput` in [types.ts](../../../../themes/cookpot/assets/js/types.ts):

- **Omit unused fields:** Never set `""` or whitespace-only strings on `item`,
  `unit`, `desc`, `prep`, or any `alt.*` field—omit the key instead.
- **No `"about"`:** Never use the word `"about"` in any string field; use a
  range `qty = [min, max]` or an `alt` block instead.
- **`qty`:** Positive number or `[min, max]` tuple with `0 < min < max` (e.g.,
  `qty = [2, 3]`). Omit `qty` for "to taste" seasonings or garnishes.
- **`unit`:** Standard unit from `UNIT_DEFINITIONS` in
  [constants.ts](../../../../themes/cookpot/assets/js/constants.ts)
  (`"pound"`, `"cup"`, `"clove"`, `"can"`, etc.). Must be **entirely
  lowercase** (uppercase fails) and **singular** (plural triggers a warning).
- **`item`:** Standard name in **singular form** (e.g., `"garlic"`, `"egg"`,
  `"grape tomato"`). The client pluralizes on display.
  - Must **not** contain `"or"` or parentheses `()`—use `alt` instead.
- **`desc` vs. `prep`:**
  - `desc`: Descriptive adjectives prepended to the item (`"fresh"`,
    `"skin-on"`, `"low-sodium"`).
  - `prep`: Preparation actions appended after a comma (`"finely chopped"`,
    `"minced"`, `"melted"`).
  - `"divided"` is a preparation term and must go in `prep`, **never** `desc`
    (also enforced on `alt.desc`).
- **`optional`:** Optional boolean (`optional = true`) for optional garnishes,
  toppings, or seasonings.
- **No duplicates per section:** Do not repeat the same `item` within one
  `category` section; combine quantities instead (e.g., with `prep = "divided"`).

### `alt` (`IngredientInputAlt`) Rules

- Alternative item: `alt = { item = "chicken broth" }`
- Secondary measurement: `alt = { qty = 1, unit = "tablespoon" }`
- Per-package size: `alt = { qty = 3, unit = "ounce", each = true }`
- **Constraints:**
  - Cannot be empty or completely redundant with the main ingredient.
  - `alt.item` cannot contain `"or"` or parentheses `()`, cannot match `item`,
    and cannot resolve to the same canonical item as `item`.
  - `alt.desc` cannot contain `"divided"`.
  - When `alt.item` is omitted, `alt.unit` cannot normalize to the same singular
    unit as `unit` (use `qty = [min, max]` instead).

## Instructions & Shortcodes

- **Exact heading:** Start the body with `## Instructions` (literally).
  [single.html](../../../../themes/cookpot/layouts/single.html#L173) strips
  `<h2 id="instructions">Instructions</h2>` to avoid duplicating the column
  header.
- **Mandatory ingredient references:** Every front-matter `item` (or its
  `alt.item`) must appear in the instructions text.
  - **Gotcha:** [isItemReferenced](../../../../themes/cookpot/assets/js/pipelines/recipeValidationPipeline.ts#L459-L574)
    masks _longer_ ingredient names before checking shorter substrings—if a
    recipe lists both `"olive oil"` and `"oil"`, mentioning only `"olive oil"`
    will not satisfy `"oil"`.
- **Quantity shortcode (`{{< qty ... >}}`):**
  - [parseSimpleQty](../../../../themes/cookpot/assets/js/simple-parser.ts#L4-L17)
    supports integers, decimals, fractions (`1/2`, `1 1/2`), and ranges (`1-2`,
    `1 to 2`) with a unit (e.g., `{{< qty "1 1/2 cups" >}}`).
  - For countable items without a standard unit, wrap only the number:
    `{{< qty "2" >}} lemons`.
- **Timer shortcode (`{{< timer ... >}}`):**
  - Wrap cooking/chilling durations: `{{< timer "5-7 minutes" >}}`,
    `{{< timer "30 seconds" >}}`, `{{< timer "1-2 hours" >}}`.
