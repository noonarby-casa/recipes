---
name: create-recipe
description: >-
  Use when adding a new recipe, importing a recipe from a URL, text, or image,
  or modifying an existing recipe in Noonarby Casa Recipes. Covers source
  ingestion, leaf bundle setup, front matter schema, shortcodes, shopping-list
  data rules, and CI verification.
---

# Creating or Updating Recipes in Noonarby Casa Recipes

Follow this workflow to add, import, or edit recipe leaf bundles under
[content/](../../../content/).

- **Detailed Ingredient & Shortcode Rules:** Load
  [references/ingredient-schema.md](./references/ingredient-schema.md) when
  authoring complex `alt` blocks, edge-case quantities, or resolving validation
  errors.
- **Shopping Data & Unit Tests:** Load
  [references/shopping-data.md](./references/shopping-data.md) whenever a
  recipe introduces an unmapped ingredient, new alias, or store package size.

## 1. Ingesting Source Material

- Extract only the recipe itself—strip blog stories, ads, affiliate blurbs, and
  external links.
- Rewrite instructions concisely using clear numbered steps with inline
  `{{< qty >}}` and `{{< timer >}}` shortcodes.
- Normalize measurements to US units defined in `UNIT_DEFINITIONS`
  ([constants.ts](../../../themes/cookpot/assets/js/constants.ts)).
- Infer reasonable `servings` and `times` when omitted but obvious; only ask
  the user when core ingredients, quantities, or steps are genuinely ambiguous.
- **When editing an existing recipe:** preserve its existing `slug`, `shortId`,
  `date`, and `featured-image.webp` unless the user asks to change them.

## 2. Leaf Bundle & Image Policy

- **Path:** `content/<recipe-slug>/index.md` (lowercase hyphenated slug).
- **Featured Image Policy (Strict):**
  - **NEVER fetch or download images from external URLs**, even when the recipe
    is provided as a URL.
  - **NEVER generate `featured-image.webp`** unless the user explicitly asks
    for one.
  - Only save `featured-image.webp` if the user directly supplies a local image
    file (or explicitly requests generation). Otherwise omit it—cards fall back
    to `/icon-600.png` and recipe pages cleanly omit the thumbnail.
  - Never create `.jpg` files or dummy/placeholder images.

## 3. TOML Front Matter & Instructions

Get the local ISO 8601 timestamp and check existing `shortId` values first:

```bash
date --iso-8601=seconds
grep -RE "shortId =" content/
```

Use [default.md](../../../themes/cookpot/archetypes/default.md) as the base,
**omitting `draft = true`** so the recipe publishes:

```toml
+++
title = "Recipe Title in Title Case"
date = 2026-01-01T12:00:00-05:00
slug = "recipe-slug-in-lowercase"
shortId = "abc"
servings = 4
times = [
  { time = "15 min", step = "prep" },
  { time = "30 min", step = "cook" }
]
recipeSource = "Noonarbys"
tags = ["dinner", "chicken"]

ingredients = [
  { category = "Main", items = [
    { qty = 1.5, unit = "pound", item = "chicken thigh", desc = "skin-on", prep = "deboned" },
    { item = "kosher salt" }
  ] }
]
+++
```

Key rules (see [references/ingredient-schema.md](./references/ingredient-schema.md)
for full linter constraints):

- **`shortId`:** Unique 2–6 lowercase letters only (`^[a-z]{2,6}$`).
- **`recipeSource`:** Always default to `"Noonarbys"` unless the user names a
  contributing person/family (e.g., `"Rickarbys"`, `"Carly Rickarby"`). Never
  use external website or blog names.
- **`tags`:** Include at least one primary tag (`"breakfast"`, `"lunch"`,
  `"dinner"`, `"dessert"`, `"vegetarian"`, `"vegan"`) plus descriptive tags.
- **`ingredients`:** Lowercase singular `unit` and singular `item`; omit unused
  fields rather than setting `""`; omit `qty` for "to taste" items; use `alt`
  for substitutes or secondary measurements.
- **`## Instructions`:** Use the exact heading `## Instructions` (stripped by
  `single.html`), reference every ingredient `item` (or `alt.item`) in the
  steps, and wrap inline amounts in `{{< qty "1/2 cup" >}}` and durations in
  `{{< timer "5-7 minutes" >}}`.

## 4. Verification Checklist

1. **Fast pipeline & schema check:**
   ```bash
   pnpm exec vitest run themes/cookpot/assets/js/pipelines/rules.test.ts themes/cookpot/assets/js/pipelines/conversions.test.ts
   ```
   If unmapped ingredients or missing test coverage are reported, follow
   [references/shopping-data.md](./references/shopping-data.md).
2. **Full CI check:** Run `pnpm run ci` (run `pnpm fix` if formatting or lint
   fails).
3. **Hugo build & `shortId` validation:** Run `hugo --minify` (validates
   `shortId` presence, format, and uniqueness via `index.json`).

## 5. Version Control (`jj`)

Follow the global `jj` skill workflow and use the commit message format
`"Add recipe: <Recipe Name>"` (or `"Update recipe: <Recipe Name>"` for edits).
