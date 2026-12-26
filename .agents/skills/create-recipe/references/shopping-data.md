# Shopping Data & Unit Tests Reference

Use this reference when `rules.test.ts` or `conversions.test.ts` reports
unmapped ingredients, unexercised rules, or missing test coverage.

## 1. Ingredient Classification (`item-rules.json` vs. `category-keywords.json`)

[rules.test.ts](../../../../themes/cookpot/assets/js/pipelines/rules.test.ts)
requires every recipe ingredient to classify to a category other than `"other"`.

1. **Check existing rules first:** Search
   [item-rules.json](../../../../themes/cookpot/assets/data/item-rules.json)
   before creating a new entry. Prefer adding a synonym/alias to an existing
   rule's `items` array when the ingredient is the same purchasable item.
2. **Add a new rule in `item-rules.json`** when introducing a distinct
   ingredient (especially if it needs singular/plural display forms,
   `"staple": true`, or `unitEquivalences`):

   ```json
   {
     "canonicalName": "graham cracker crumb",
     "category": "baking",
     "items": [
       {
         "singular": "graham cracker crumb",
         "plural": "graham cracker crumbs",
         "aliases": ["graham cracker"]
       }
     ]
   }
   ```

   - Set `"staple": true` for pantry staples that do not usually need to be
     purchased for each recipe (e.g., salt, oil, spices, baking staples).
   - Add `"unitEquivalences"` when converting between countable/package units
     and volume/weight (e.g., `"head": { "base": "clove", "factor": 10 }`).
     Avoid inconsistent inverse loops (`rules.test.ts` verifies consistency).

3. **Update `category-keywords.json`**
   ([category-keywords.json](../../../../themes/cookpot/assets/data/category-keywords.json))
   only when a general category keyword is needed. Never add a keyword that
   already exists in another category (enforced by `rules.test.ts`).

## 2. Optional Store Package Sizes (`us-grocery.json`)

Only update
[us-grocery.json](../../../../themes/cookpot/assets/data/stores/us-grocery.json)
when a new ingredient is bought in standard grocery package sizes (e.g., cans,
cartons, tubs):

```json
"ricotta": [
  [1, "half-pint (8 oz)"],
  [1, "pint (16 oz)"],
  [1, "quart (32 oz)"]
]
```

- Keys must match a `canonicalName`, rule synonym, or recipe ingredient.
- Every unit in the size tuples must be a universal unit (volume/weight) or
  defined in the item's `unitEquivalences` in `item-rules.json`.

## 3. Unit Tests (`conversions.test.ts`)

[conversions.test.ts](../../../../themes/cookpot/assets/js/pipelines/conversions.test.ts)
enforces three invariants across `INGREDIENT_TEST_CASES`:

1. Every unique `item` across all recipes in `content/` has at least one test
   case matching `input.item`.
2. Every rule in `ITEM_RULES` is exercised by at least one test case.
3. Every `unit` used across recipes and test cases is registered in
   `UNIT_DEFINITIONS` ([constants.ts](../../../../themes/cookpot/assets/js/constants.ts))
   or is a recognized package/count unit.

Example test case in `INGREDIENT_TEST_CASES`:

```ts
{
  input: {
    item: 'graham cracker crumb',
    qty: 2,
    unit: 'cup',
  },
  expectedList: 'buy',
  expectedItem: {
    item: 'graham cracker crumb',
    qty: null,
    unit: '',
    category: 'baking',
  },
},
```

- Use `expectedList: 'staple'` (with `staple: 'in-pantry'`) for pantry staples,
  `'optional'` when `input.optional` is `true`, and `'buy'` otherwise.

## 4. Re-Run Verification

```bash
pnpm exec vitest run themes/cookpot/assets/js/pipelines/rules.test.ts themes/cookpot/assets/js/pipelines/conversions.test.ts
pnpm run ci
hugo --minify
```
