import { test, expect } from '@playwright/test';

test.describe('Multi-Meal Cook Mode & Meal Plan Integration', () => {
  test('renders interleaved recipe steps with hydrated inline timers on /cook/', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(
      '/cook/?recipes=asian-noodle-chicken-salad,bang-bang-chicken',
    );

    const stepCards = page.locator('.timeline-step-card');
    await expect(stepCards.first()).toBeVisible();
    const count = await stepCards.count();
    expect(count).toBeGreaterThanOrEqual(10);

    // Inline recipe quantities and hydrated timers should be rendered inside step text
    await expect(
      page.locator('.step-instruction-text .recipe-quantity').first(),
    ).toBeVisible();

    const firstTimer = page
      .locator('.step-instruction-text .recipe-timer')
      .first();
    await expect(firstTimer).toBeVisible();

    const timerBtn = firstTimer.locator('.recipe-timer-btn');
    await timerBtn.click();

    await expect(firstTimer).toHaveClass(/has-started/);
    await expect(firstTimer).toHaveClass(/is-running/);
  });

  test('scrolls ingredients and timeline columns independently on desktop like single recipe page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(
      '/cook/?recipes=asian-noodle-chicken-salad,bang-bang-chicken',
    );

    const ingredientsCol = page.locator('.cook-ingredients-column');
    const instructionsCol = page.locator('.cook-instructions-column');
    await expect(ingredientsCol).toBeVisible();
    await expect(instructionsCol).toBeVisible();

    const layoutMetrics = await page.evaluate(() => {
      const body = document.body;
      const ing = document.querySelector<HTMLElement>(
        '.cook-ingredients-column',
      );
      const inst = document.querySelector<HTMLElement>(
        '.cook-instructions-column',
      );
      const footer = document.querySelector<HTMLElement>('footer');
      return {
        bodyOverflowY: getComputedStyle(body).overflowY,
        bodyClientHeight: body.clientHeight,
        viewportHeight: window.innerHeight,
        footerBottom: footer ? footer.getBoundingClientRect().bottom : 0,
        ingScrollable: ing ? ing.scrollHeight > ing.clientHeight : false,
        instScrollable: inst ? inst.scrollHeight > inst.clientHeight : false,
      };
    });

    expect(layoutMetrics.bodyOverflowY).toBe('hidden');
    expect(layoutMetrics.bodyClientHeight).toBe(layoutMetrics.viewportHeight);
    expect(layoutMetrics.footerBottom).toBeLessThanOrEqual(
      layoutMetrics.viewportHeight + 1,
    );
    expect(layoutMetrics.ingScrollable).toBe(true);
    expect(layoutMetrics.instScrollable).toBe(true);

    // Scroll shadows should appear initially and update when scrolling
    await expect(instructionsCol).toHaveClass(/can-scroll-down/);
    await expect(instructionsCol).not.toHaveClass(/can-scroll-up/);

    await instructionsCol.evaluate((el) => {
      el.scrollTop = 200;
    });

    await expect(instructionsCol).toHaveClass(/can-scroll-up/);
  });

  test('keeps remaining recipe colors unchanged when a recipe is removed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(
      '/cook/?recipes=asian-noodle-chicken-salad,bang-bang-chicken',
    );

    const chips = page.locator('.dish-chip');
    await expect(chips).toHaveCount(2);

    // Header dish cards should display loaded recipe thumbnails
    const chipImg = chips.first().locator('.dish-chip-img');
    await expect(chipImg).toHaveAttribute('src', /\.webp$/);
    const chipImgLoaded = await chipImg.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
    );
    expect(chipImgLoaded).toBe(true);

    const secondChip = chips.nth(1);
    const secondTitle = await secondChip
      .locator('.dish-chip-title')
      .innerText();
    const secondColorBefore = await secondChip.evaluate((el) =>
      el.style.getPropertyValue('--chip-border').trim(),
    );
    const secondIngColorBefore = await page
      .locator('.dish-group-header')
      .nth(1)
      .evaluate((el) => el.style.color);

    // Remove the first recipe
    await chips.first().locator('.dish-chip-remove').click();
    await expect(chips).toHaveCount(1);

    const remainingChip = chips.first();
    await expect(remainingChip.locator('.dish-chip-title')).toHaveText(
      secondTitle,
    );

    const remainingChipColor = await remainingChip.evaluate((el) =>
      el.style.getPropertyValue('--chip-border').trim(),
    );
    const remainingIngColor = await page
      .locator('.dish-group-header')
      .first()
      .evaluate((el) => el.style.color);
    const remainingStepAccent = await page
      .locator('.timeline-step-card')
      .first()
      .evaluate((el) => el.style.getPropertyValue('--dish-accent').trim());

    expect(remainingChipColor).toBe(secondColorBefore);
    expect(remainingIngColor).toBe(secondIngColorBefore);
    expect(remainingStepAccent).toBe(secondColorBefore);
    expect(new URL(page.url()).search).toBe('?recipes=bbc');
  });

  test('renders recipe images and highlights all active dishes in their colors in the Add Dish modal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/cook/?recipes=anc,bbc');

    const chips = page.locator('.dish-chip');
    await expect(chips).toHaveCount(2);

    // Header dish cards should display loaded recipe thumbnails
    const chipImg = chips.first().locator('.dish-chip-img');
    await expect(chipImg).toHaveAttribute('src', /\.webp$/);
    const chipImgLoaded = await chipImg.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
    );
    expect(chipImgLoaded).toBe(true);

    const chipColors = await chips.evaluateAll((els) =>
      els.map((el) => ({
        title: el.querySelector('.dish-chip-title')?.textContent?.trim() ?? '',
        border: (el as HTMLElement).style
          .getPropertyValue('--chip-border')
          .trim(),
      })),
    );

    await page.locator('.cook-pairing-btn').click();
    const modal = page.locator('.selector-modal-content');
    await expect(modal).toBeVisible();

    const plannedCards = modal.locator('.browse-card.planned');
    await expect(plannedCards).toHaveCount(2);

    const cardHighlights = await plannedCards.evaluateAll((els) =>
      els.map((el) => ({
        title: el.querySelector('.browse-title')?.textContent?.trim() ?? '',
        border: (el as HTMLElement).style
          .getPropertyValue('--planned-border')
          .trim(),
      })),
    );

    for (const chip of chipColors) {
      const match = cardHighlights.find((c) => c.title === chip.title);
      expect(match).toBeDefined();
      expect(match?.border).toBe(chip.border);
    }

    // Verify recipe thumbnail images load and do not fall back to the default icon
    const firstImg = modal.locator('.browse-img').first();
    await expect(firstImg).toHaveAttribute('src', /\.webp$/);
    const loaded = await firstImg.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
    );
    expect(loaded).toBe(true);
  });

  test('shows cook icon on /plan/ only in view mode for calendar days with 2+ catalog recipes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/plan/');

    // Switch to edit mode and add 1 recipe to the first day column
    await page.click('#mode-edit-btn');
    const firstDay = page.locator('.day-column').first();
    await firstDay.locator('.empty-slot-box').click();
    await page.locator('.selector-modal-content .card-wrapper').first().click();

    // With 1 recipe, cook icon is hidden in edit and view modes
    await expect(firstDay.locator('.day-header-cook-btn')).toHaveCount(0);
    await page.click('#mode-view-btn');
    await expect(firstDay.locator('.day-header-cook-btn')).toHaveCount(0);

    // Switch back to edit mode and add a 2nd recipe to the same day
    await page.click('#mode-edit-btn');
    await firstDay.locator('.day-header-add-btn').click();
    await page.locator('.selector-modal-content .card-wrapper').nth(1).click();

    // Still hidden in edit mode
    await expect(firstDay.locator('.day-header-cook-btn')).toHaveCount(0);

    // Visible in view mode and links to /cook/?recipes=<shortId>,<shortId>
    await page.click('#mode-view-btn');
    const cookLink = firstDay.locator('.day-header-cook-btn');
    await expect(cookLink).toBeVisible();
    const href = await cookLink.getAttribute('href');
    expect(href).toMatch(/^\/cook\/\?recipes=[a-z]{2,6},[a-z]{2,6}$/);
  });

  test('shows single-recipe mobile toggle only below 768px and shopping toggle on desktop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/bang-bang-chicken/');

    await expect(page.locator('.recipe-mobile-view-toggle')).toBeHidden();
    await expect(page.locator('.shopping-view-toggle')).toBeVisible();

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/bang-bang-chicken/');

    await expect(page.locator('.recipe-mobile-view-toggle')).toBeVisible();
    await expect(page.locator('.shopping-view-toggle')).toBeHidden();
  });

  test('renders cook pairing button as icon-only inline next to favorite button on single recipe page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/bang-bang-chicken/');

    const cookBtn = page.locator(
      '.recipe-scale-actions .cook-pairing-btn.variant-icon',
    );
    const favBtn = page.locator('.recipe-scale-actions #recipe-favorite-btn');

    await expect(cookBtn).toBeVisible();
    await expect(favBtn).toBeVisible();
    await expect(cookBtn.locator('.cook-btn-label')).toHaveCount(0);

    const [cookBox, favBox] = await Promise.all([
      cookBtn.boundingBox(),
      favBtn.boundingBox(),
    ]);
    expect(cookBox).not.toBeNull();
    expect(favBox).not.toBeNull();
    if (cookBox && favBox) {
      expect(Math.abs(cookBox.y - favBox.y)).toBeLessThanOrEqual(2);
      expect(cookBox.x).toBeLessThan(favBox.x);
    }
  });

  test('adjusts Ready at time, syncs ?at=HH:MM URL, renders per-step clock badges, and resets cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/cook/?recipes=anc,bbc');

    const readyInput = page.locator('.ready-at-input');
    await expect(readyInput).toBeVisible();

    const firstClockBadge = page.locator('.step-clock-badge').first();
    await expect(firstClockBadge).toBeVisible();
    await expect(firstClockBadge).toHaveText(/^\d{1,2}:\d{2}\s[AP]M$/);

    // Pin a custom Ready at time (18:30 -> 6:30 PM)
    await readyInput.fill('18:30');
    await readyInput.dispatchEvent('change');

    expect(new URL(page.url()).search).toBe('?recipes=anc,bbc&at=18:30');
    await expect(page.locator('.ready-at-reset-btn')).toBeVisible();
    await expect(page.locator('.timeline-finish-card')).toContainText(
      '6:30 PM',
    );

    const pinnedFirstStepTime = await firstClockBadge.innerText();

    // Reload should preserve pinned Ready at time and identical step clock badge
    await page.reload();
    await expect(readyInput).toHaveValue('18:30');
    await expect(firstClockBadge).toHaveText(pinnedFirstStepTime);

    // Resetting clears ?at= from URL and hides reset button
    await page.locator('.ready-at-reset-btn').click();
    expect(new URL(page.url()).search).toBe('?recipes=anc,bbc');
    await expect(page.locator('.ready-at-reset-btn')).toHaveCount(0);
  });
});
