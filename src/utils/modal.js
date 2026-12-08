const SHOP_QUANTITY_HARD_CAP = 999;

/** Shared class for in-game dollar amounts (Luckiest Guy + baseline nudge in CSS). */
export const MODAL_LUCKIEST_FIGURE_CLASS = 'modal-luckiest-figure';

/**
 * Apply {@link MODAL_LUCKIEST_FIGURE_CLASS} and size/color for a currency figure.
 * @param {HTMLElement|null|undefined} el
 * @param {number|string} fontSize
 * @param {string} [color='#00FF88']
 * @param {string} [extraCss='']
 */
export function stampModalCurrencyFigure(el, fontSize, color = '#00FF88', extraCss = '') {
  if (!el) return;
  el.classList.add(MODAL_LUCKIEST_FIGURE_CLASS);
  const fs = typeof fontSize === 'number' ? `${fontSize}px` : fontSize;
  el.style.cssText = `color: ${color}; font-size: ${fs}; font-weight: 400; line-height: 1; ${extraCss}`;
}

/**
 * Inline style for currency spans when class is set separately (e.g. nested in a flex row).
 * @param {number|string} fontSize
 * @param {string} [color='#00FF88']
 * @param {string} [extraCss='']
 */
export function modalCurrencyFigureInlineStyle(fontSize, color = '#00FF88', extraCss = '') {
  const fs = typeof fontSize === 'number' ? `${fontSize}px` : fontSize;
  return `font-size: ${fs}; font-weight: 400; color: ${color}; line-height: 1; ${extraCss}`;
}

/**
 * Total cost for `quantity` units at a flat unit price.
 * @param {number} unitCost
 * @param {number} quantity
 */
function flatPurchaseTotalCost(unitCost, quantity) {
  const unit = Math.max(0, Number(unitCost) || 0);
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  return unit * qty;
}

/**
 * Max units affordable for the given currency / cost function.
 * @param {number} currency
 * @param {(quantity: number) => number} getTotalCost
 * @param {number} [hardMax]
 */
function maxAffordablePurchaseQuantity(currency, getTotalCost, hardMax = SHOP_QUANTITY_HARD_CAP) {
  const money = Math.max(0, Number(currency) || 0);
  const cap = Math.max(0, Math.floor(Number(hardMax) || 0));
  if (cap <= 0 || typeof getTotalCost !== 'function') return 0;

  let maxQty = 0;
  for (let qty = 1; qty <= cap; qty++) {
    const total = Number(getTotalCost(qty)) || 0;
    if (total > money) break;
    maxQty = qty;
  }
  return maxQty;
}

/**
 * Format the cost line for quantity purchases.
 * Flat prices show `$400 × 2 = $800` when qty > 1; escalating totals show `$total` only.
 * @param {number} unitCost
 * @param {number} quantity
 * @param {number} totalCost
 * @param {boolean} isFlatPricing
 */
function formatPurchaseCostLabel(unitCost, quantity, totalCost, isFlatPricing) {
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  const total = Math.max(0, Math.floor(Number(totalCost) || 0));
  if (qty > 1 && isFlatPricing) {
    const unit = Math.max(0, Math.floor(Number(unitCost) || 0));
    return `$${unit} × ${qty} = $${total}`;
  }
  return `$${total}`;
}

/**
 * Nested "Maximum purchase?" confirm stacked above the active shop quantity modal.
 * Does not close or replace #confirmModal.
 * @param {{ quantity: number, totalCost: number, message?: string }} opts
 * @returns {Promise<boolean>}
 */
function showMaxPurchaseConfirmModal({ quantity, totalCost, message } = {}) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('confirmModalMax');
    const titleEl = document.getElementById('confirmMaxTitle');
    const msgEl = document.getElementById('confirmMaxMessage');
    const costEl = document.getElementById('confirmMaxCost');
    const okBtn = document.getElementById('confirmMaxOkBtn');
    const cancelBtn = document.getElementById('confirmMaxCancelBtn');

    if (!overlay || !titleEl || !msgEl || !okBtn || !cancelBtn) {
      resolve(false);
      return;
    }

    const qty = Math.max(0, Math.floor(Number(quantity) || 0));
    const total = Math.max(0, Math.floor(Number(totalCost) || 0));

    titleEl.textContent = 'Maximum purchase?';
    msgEl.style.display = 'block';
    msgEl.style.color = '#FFFFFF';
    msgEl.textContent = message
      || `You're about to spend all of your money on this item (${qty}×).`;

    if (costEl) {
      costEl.style.display = 'flex';
      costEl.style.cssText =
        'display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 12px; margin-bottom: 8px;';
      costEl.replaceChildren();
      const currencyIcon = document.createElement('img');
      currencyIcon.src = 'assets/images/misc/total_earned.png';
      currencyIcon.alt = '';
      currencyIcon.style.cssText = 'width: 40px; height: auto; image-rendering: crisp-edges;';
      const amountSpan = document.createElement('span');
      amountSpan.className = 'modal-cost-amount';
      amountSpan.textContent = `$${total}`;
      amountSpan.style.cssText = 'color: #00FF88; font-size: 36px; font-weight: bold;';
      costEl.appendChild(currencyIcon);
      costEl.appendChild(amountSpan);
    }

    okBtn.className = 'choice-btn cta-button cta-lime';
    okBtn.innerHTML = '';
    const img = document.createElement('img');
    img.src = 'assets/images/misc/total_earned.png';
    img.style.cssText = 'margin-right: 8px;';
    okBtn.appendChild(img);
    const textSpan = document.createElement('span');
    textSpan.textContent = 'Purchase';
    okBtn.appendChild(textSpan);
    cancelBtn.textContent = 'Cancel';

    overlay.style.background = 'rgba(0, 0, 0, 0.55)';
    overlay.style.pointerEvents = 'auto';
    overlay.classList.add('confirm-modal-purchase');
    openModalOverlay(overlay);

    let settled = false;
    const detach = () => {
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeyDown);
    };
    const finish = async (result) => {
      if (settled) return;
      settled = true;
      detach();
      await closeModalOverlay(overlay, {
        extraRemove: ['confirm-modal-purchase'],
        onDone: () => {
          if (costEl) {
            costEl.replaceChildren();
            costEl.style.display = 'none';
          }
        },
      });
      resolve(result);
    };
    const onOk = () => {
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('button1');
      }
      void finish(true);
    };
    const onCancel = () => {
      void finish(false);
    };
    const onBackdrop = (e) => {
      if (e.target === overlay) onCancel();
    };
    const onKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onOk();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeyDown);
  });
}

/** Default shop purchase modal icon width before scaling (see {@link scalePurchaseConfirmItemIconHtml}). */
export const PURCHASE_CONFIRM_ITEM_ICON_BASE_PX = 64;

const PURCHASE_CONFIRM_ICON_SCALE = 1.5;
/** Extra multiplier on suppression bomb bundle art only (after {@link PURCHASE_CONFIRM_ICON_SCALE}). */
const PURCHASE_CONFIRM_BUNDLE_EXTRA_SCALE = 1.25;

/**
 * Enlarge purchase-confirm item art (+50% on every `img` width; +25% more for suppression bundles).
 * @param {string|null|undefined} html
 * @returns {string|null|undefined}
 */
export function scalePurchaseConfirmItemIconHtml(html) {
  if (!html || typeof html !== 'string') return html;
  if (/modal-purchase-tower-icon|assets\/images\/towers\//i.test(html)) {
    return html;
  }
  const isBundle = /suppression_bundle/i.test(html);
  const extra = isBundle ? PURCHASE_CONFIRM_BUNDLE_EXTRA_SCALE : 1;
  return html.replace(
    /(<img\b[^>]*\bstyle="[^"]*?\b)width:\s*(\d+(?:\.\d+)?)px/gi,
    (_match, prefix, w) => `${prefix}width: ${Math.round(Number(w) * PURCHASE_CONFIRM_ICON_SCALE * extra)}px`
  );
}

// Simple reusable confirm modal helper
export function showConfirmModal({
  title = 'Confirm',
  message = 'Are you sure?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  confirmButtonClass = 'cta-lime',
  itemIcon = null,
  cost = null,
  /** Prefix for cost row when `cost` is set (e.g. "Finder's Fee"). */
  costLabel = null,
  confirmButtonIcon = null,
  aboveTutorial = false,
  muteCancelClickSfx = false,
  /** When true, `message` is set as `innerHTML` (caller must supply safe HTML). */
  messageIsHtml = false,
  /** Place `itemIcon` above the title instead of between title and message. */
  itemIconAboveTitle = false,
  /** Hide cancel; backdrop and Escape dismiss like OK (informational dialogs). */
  hideCancel = false,
  /** Pin dialog toward the right (same layout as shop purchase confirms). */
  pinDialogRight = false,
  /** When `cost` is set: `'spend'` (default) shows red −$ on confirm; `'gain'` shows green +$ like wave rewards. */
  currencyFloatDirection = 'spend',
  /**
   * Shop multi-buy quantity selector.
   * - `true` / `false` force on/off
   * - default: on for `confirmText === 'Purchase'` with a spend `cost`
   */
  allowQuantity = null,
  /** Player currency for affordability cap (defaults to `window.gameState.player.currency`). */
  playerCurrency = null,
  /** Optional hard max (e.g. 1 for one-time items). */
  maxQuantity = null,
  /** Optional `(quantity) => totalCost` for escalating prices. Defaults to `cost * quantity`. */
  getPurchaseTotalCost = null,
  /** Initial selected quantity (clamped to affordability). */
  initialQuantity = 1,
  /**
   * When true, quantity stays fixed (e.g. tutorial shield purchase).
   * Up/down clicks still fire but show the tutorial-blocked notice instead of changing qty.
   */
  lockQuantity = false,
  /** Optional CSS color for the title (reset on close). */
  titleColor = null,
  /** Optional DOM node used as the primary confirm button's content. */
  confirmButtonContent = null,
  /** Optional third button (e.g. "Use All") after the primary confirm. */
  extraConfirmText = null,
  extraConfirmButtonClass = 'cta-lime',
  extraConfirmButtonContent = null,
  extraConfirmButtonIcon = null,
  extraConfirmValue = 'extra',
  /** Place the extra button before the primary confirm (Cancel | Extra | Confirm). */
  extraConfirmBeforePrimary = false,
  /** Stack Cancel full-width under the action buttons (Repair | Destroy, then Cancel). */
  cancelBelowActions = false,
  /** Stack primary confirm full-width above Cancel (both 100% width). */
  stackChoicesVertical = false,
  /** Skip the red −$ / green +$ confirm float (caller will float later, e.g. bundle receipts). */
  skipCurrencyFloat = false,
  /** Extra class on the overlay (removed when the modal closes). */
  overlayClass = null,
} = {}) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmTitle');
    const msgEl = document.getElementById('confirmMessage');
    const okBtn = document.getElementById('confirmOkBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');
    const choicesRow = okBtn?.parentElement;

    if (!overlay || !titleEl || !msgEl || !okBtn || !cancelBtn) {
      // Fallback: resolve false if modal elements are missing
      resolve(false);
      return;
    }

    // Set content
    titleEl.textContent = title;
    titleEl.style.color = titleColor || '';
    choicesRow?.querySelectorAll('.modal-extra-confirm-btn').forEach((el) => el.remove());
    if (choicesRow) {
      choicesRow.classList.remove('modal-choices-triple');
      choicesRow.classList.remove('modal-choices-cancel-below');
      choicesRow.classList.remove('modal-choices-stacked');
    }
    overlay.classList.remove('confirm-modal-compact');

    titleEl.parentNode.querySelectorAll('.modal-item-icon').forEach((el) => el.remove());
    msgEl.parentNode.querySelector('.modal-purchase-item-row')?.remove();
    msgEl.parentNode.querySelector('.modal-quantity-selector')?.remove();
    msgEl.parentNode.querySelector('.modal-cost-display')?.remove();
    
    // Show message (description) unless the caller passed an empty string
    if (message) {
      msgEl.style.display = 'block';
      if (messageIsHtml) {
        msgEl.innerHTML = message;
        msgEl.style.color = '';
      } else {
        msgEl.textContent = message;
        msgEl.style.color = '#FFFFFF';
      }
    } else {
      msgEl.textContent = '';
      msgEl.innerHTML = '';
      msgEl.style.display = 'none';
    }
    
    // Check if this is a purchase or upgrade that should show cost
    const isPurchase = confirmText === 'Purchase';
    const isUpgrade = confirmText === 'Upgrade';
    const isCostedAction = cost !== null;
    const isCurrencyGain = isCostedAction && currencyFloatDirection === 'gain';
    const resolvedCurrency = Number(
      playerCurrency ??
        (typeof window !== 'undefined' ? window.gameState?.player?.currency : 0) ??
        0
    ) || 0;
    const enableQuantity =
      allowQuantity === true ||
      (allowQuantity !== false && isPurchase && isCostedAction && !isCurrencyGain);

    // Item icon (standalone, or later wrapped with quantity as: icon × qty)
    let iconContainer = null;
    const isTowerPurchaseConfirmIcon =
      itemIcon && typeof itemIcon === 'string' && /modal-purchase-tower-icon/i.test(itemIcon);
    const resolvedItemIcon =
      isPurchase && itemIcon && typeof itemIcon === 'string'
        ? scalePurchaseConfirmItemIconHtml(itemIcon)
        : itemIcon;
    if (resolvedItemIcon) {
      iconContainer = document.createElement('div');
      iconContainer.className = itemIconAboveTitle
        ? 'modal-item-icon modal-item-icon--above-title'
        : 'modal-item-icon';
      iconContainer.innerHTML = resolvedItemIcon;
      if (typeof window !== 'undefined' && window.alignInventorySpinTurretPivot) {
        iconContainer.querySelectorAll('.inventory-spin-turret').forEach((img) => {
          delete img.dataset.pivotAligned;
          if (img.complete && img.naturalWidth) window.alignInventorySpinTurretPivot(img);
          else img.addEventListener('load', () => window.alignInventorySpinTurretPivot(img), { once: true });
        });
      }
      if (itemIconAboveTitle) {
        titleEl.parentNode.insertBefore(iconContainer, titleEl);
      } else {
        msgEl.parentNode.insertBefore(iconContainer, msgEl);
      }
    }

    const unitCost = isCostedAction ? Math.max(0, Number(cost) || 0) : 0;
    const isFlatPricing = typeof getPurchaseTotalCost !== 'function';
    const resolveTotalCost = (quantity) => {
      if (typeof getPurchaseTotalCost === 'function') {
        return Math.max(0, Math.floor(Number(getPurchaseTotalCost(quantity)) || 0));
      }
      return flatPurchaseTotalCost(unitCost, quantity);
    };

    const hardMax =
      maxQuantity != null
        ? Math.min(SHOP_QUANTITY_HARD_CAP, Math.max(0, Math.floor(Number(maxQuantity) || 0)))
        : SHOP_QUANTITY_HARD_CAP;
    const maxAffordable = enableQuantity
      ? maxAffordablePurchaseQuantity(resolvedCurrency, resolveTotalCost, hardMax)
      : hardMax;

    let selectedQuantity = enableQuantity
      ? Math.min(maxAffordable, Math.max(0, Math.floor(Number(initialQuantity) || 0)))
      : 1;
    // Prefer starting at 1 when the player can afford at least one
    if (enableQuantity && selectedQuantity === 0 && maxAffordable >= 1) {
      selectedQuantity = 1;
    } else if (enableQuantity && selectedQuantity < 1 && maxAffordable >= 1) {
      selectedQuantity = Math.min(1, maxAffordable);
    }

    let amountSpan = null;
    let qtyValueEl = null;
    let qtyUpBtn = null;
    let qtyDownBtn = null;
    let qtyUp5Btn = null;
    let qtyDown5Btn = null;
    let qtyMaxBtn = null;
    let qtyMaxCountEl = null;
    let currentTotalCost = isCostedAction ? resolveTotalCost(enableQuantity ? selectedQuantity : 1) : 0;
    let maxConfirmOpen = false;

    const syncQuantityUi = () => {
      if (!enableQuantity) return;
      currentTotalCost = resolveTotalCost(selectedQuantity);
      if (qtyValueEl) qtyValueEl.textContent = String(selectedQuantity);
      if (qtyUpBtn) {
        // Tutorial lock: keep arrows clickable so we can show the blocked notice
        const canIncrease = lockQuantity
          ? true
          : selectedQuantity < maxAffordable &&
            resolveTotalCost(selectedQuantity + 1) <= resolvedCurrency;
        qtyUpBtn.disabled = !canIncrease;
        qtyUpBtn.classList.toggle('is-disabled', !canIncrease && !lockQuantity);
      }
      if (qtyDownBtn) {
        // Minimum purchase quantity is 1 (never allow 0 via the stepper)
        const canDecrease = lockQuantity ? true : selectedQuantity > 1;
        qtyDownBtn.disabled = !canDecrease;
        qtyDownBtn.classList.toggle('is-disabled', !canDecrease && !lockQuantity);
      }
      if (qtyUp5Btn) {
        const canIncrease5 = lockQuantity
          ? true
          : selectedQuantity < maxAffordable &&
            resolveTotalCost(Math.min(maxAffordable, selectedQuantity + 5)) <= resolvedCurrency &&
            selectedQuantity + 1 <= maxAffordable;
        qtyUp5Btn.disabled = !canIncrease5;
        qtyUp5Btn.classList.toggle('is-disabled', !canIncrease5 && !lockQuantity);
      }
      if (qtyDown5Btn) {
        const canDecrease5 = lockQuantity ? true : selectedQuantity > 1;
        qtyDown5Btn.disabled = !canDecrease5;
        qtyDown5Btn.classList.toggle('is-disabled', !canDecrease5 && !lockQuantity);
      }
      if (qtyMaxBtn) {
        const canMax = lockQuantity ? true : maxAffordable >= 1;
        qtyMaxBtn.disabled = !canMax;
        qtyMaxBtn.classList.toggle('is-disabled', !canMax && !lockQuantity);
      }
      if (qtyMaxCountEl) {
        qtyMaxCountEl.textContent = `x${Math.max(0, maxAffordable)}`;
      }
      if (amountSpan) {
        const label = formatPurchaseCostLabel(
          unitCost,
          selectedQuantity,
          currentTotalCost,
          isFlatPricing
        );
        amountSpan.textContent = label;
        // Slightly smaller when showing "$unit × qty = $total"
        amountSpan.style.fontSize =
          selectedQuantity > 1 && isFlatPricing && label.includes('×') ? '28px' : '36px';
      }
      const canPurchase = selectedQuantity > 0 && currentTotalCost <= resolvedCurrency;
      okBtn.disabled = !canPurchase;
      okBtn.classList.toggle('is-disabled', !canPurchase);
      okBtn.style.opacity = canPurchase ? '' : '0.45';
      okBtn.style.pointerEvents = canPurchase ? '' : 'none';
    };

    if (enableQuantity) {
      const qtyWrap = document.createElement('div');
      qtyWrap.className = 'modal-quantity-selector';
      qtyWrap.setAttribute('role', 'group');
      qtyWrap.setAttribute('aria-label', 'Purchase quantity');

      qtyUp5Btn = document.createElement('button');
      qtyUp5Btn.type = 'button';
      qtyUp5Btn.className = 'modal-quantity-btn modal-quantity-btn-step5 modal-quantity-btn-up5';
      qtyUp5Btn.setAttribute('aria-label', 'Increase quantity by 5');
      qtyUp5Btn.setAttribute('data-no-click-sfx', '1');
      qtyUp5Btn.innerHTML =
        '<span class="modal-quantity-btn-arrow" aria-hidden="true">▲</span><span class="modal-quantity-btn-step-label" aria-hidden="true">×5</span>';

      qtyUpBtn = document.createElement('button');
      qtyUpBtn.type = 'button';
      qtyUpBtn.className = 'modal-quantity-btn modal-quantity-btn-up';
      qtyUpBtn.setAttribute('aria-label', 'Increase quantity');
      qtyUpBtn.setAttribute('data-no-click-sfx', '1');
      qtyUpBtn.innerHTML = '<span aria-hidden="true">▲</span>';

      qtyValueEl = document.createElement('div');
      qtyValueEl.className = 'modal-quantity-value';
      qtyValueEl.setAttribute('aria-live', 'polite');
      qtyValueEl.textContent = String(selectedQuantity);

      qtyDownBtn = document.createElement('button');
      qtyDownBtn.type = 'button';
      qtyDownBtn.className = 'modal-quantity-btn modal-quantity-btn-down';
      qtyDownBtn.setAttribute('aria-label', 'Decrease quantity');
      qtyDownBtn.setAttribute('data-no-click-sfx', '1');
      qtyDownBtn.innerHTML = '<span aria-hidden="true">▼</span>';

      qtyDown5Btn = document.createElement('button');
      qtyDown5Btn.type = 'button';
      qtyDown5Btn.className = 'modal-quantity-btn modal-quantity-btn-step5 modal-quantity-btn-down5';
      qtyDown5Btn.setAttribute('aria-label', 'Decrease quantity by 5');
      qtyDown5Btn.setAttribute('data-no-click-sfx', '1');
      qtyDown5Btn.innerHTML =
        '<span class="modal-quantity-btn-arrow" aria-hidden="true">▼</span><span class="modal-quantity-btn-step-label" aria-hidden="true">×5</span>';

      qtyWrap.appendChild(qtyUp5Btn);
      qtyWrap.appendChild(qtyUpBtn);
      qtyWrap.appendChild(qtyValueEl);
      qtyWrap.appendChild(qtyDownBtn);
      qtyWrap.appendChild(qtyDown5Btn);

      qtyMaxBtn = document.createElement('button');
      qtyMaxBtn.type = 'button';
      qtyMaxBtn.className = 'choice-btn cta-button cta-purple modal-quantity-max-btn';
      qtyMaxBtn.setAttribute('aria-label', 'Set quantity to maximum affordable');
      qtyMaxBtn.setAttribute('data-no-click-sfx', '1');
      const maxLabel = document.createElement('span');
      maxLabel.className = 'modal-quantity-max-label';
      maxLabel.textContent = 'MAX';
      qtyMaxCountEl = document.createElement('span');
      qtyMaxCountEl.className = 'modal-quantity-max-count';
      qtyMaxCountEl.textContent = `x${Math.max(0, maxAffordable)}`;
      qtyMaxBtn.appendChild(maxLabel);
      qtyMaxBtn.appendChild(qtyMaxCountEl);

      // Layout: [item icon] × [qty stepper] [max]
      const itemRow = document.createElement('div');
      itemRow.className = 'modal-purchase-item-row';
      if (isTowerPurchaseConfirmIcon) {
        itemRow.classList.add('modal-purchase-item-row--tower');
      }

      if (iconContainer) {
        iconContainer.classList.add('modal-item-icon--with-qty');
        itemRow.appendChild(iconContainer);
      }

      const timesEl = document.createElement('span');
      timesEl.className = 'modal-quantity-times';
      timesEl.setAttribute('aria-hidden', 'true');
      timesEl.textContent = '×';
      itemRow.appendChild(timesEl);
      itemRow.appendChild(qtyWrap);
      itemRow.appendChild(qtyMaxBtn);
      msgEl.parentNode.insertBefore(itemRow, msgEl);

      const notifyQuantityLocked = (e) => {
        const notify = typeof window !== 'undefined'
          ? window.gameState?.showTutorialBlockedNotification
          : null;
        if (typeof notify === 'function') {
          notify(e?.clientX ?? 0, e?.clientY ?? 0);
        }
      };

      const playQtyClick = () => {
        if (typeof window !== 'undefined' && window.AudioManager) {
          window.AudioManager.playSFX('button1');
        }
      };

      qtyUpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lockQuantity) {
          notifyQuantityLocked(e);
          return;
        }
        if (qtyUpBtn.disabled) return;
        playQtyClick();
        selectedQuantity = Math.min(maxAffordable, selectedQuantity + 1);
        syncQuantityUi();
      });
      qtyDownBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lockQuantity) {
          notifyQuantityLocked(e);
          return;
        }
        if (qtyDownBtn.disabled) return;
        playQtyClick();
        selectedQuantity = Math.max(1, selectedQuantity - 1);
        syncQuantityUi();
      });
      qtyUp5Btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lockQuantity) {
          notifyQuantityLocked(e);
          return;
        }
        if (qtyUp5Btn.disabled) return;
        playQtyClick();
        selectedQuantity = Math.min(maxAffordable, selectedQuantity + 5);
        syncQuantityUi();
      });
      qtyDown5Btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lockQuantity) {
          notifyQuantityLocked(e);
          return;
        }
        if (qtyDown5Btn.disabled) return;
        playQtyClick();
        selectedQuantity = Math.max(1, selectedQuantity - 5);
        syncQuantityUi();
      });
      qtyMaxBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lockQuantity) {
          notifyQuantityLocked(e);
          return;
        }
        if (qtyMaxBtn.disabled || maxConfirmOpen || maxAffordable < 1) return;
        playQtyClick();
        maxConfirmOpen = true;
        const maxQty = maxAffordable;
        const maxTotal = resolveTotalCost(maxQty);
        void showMaxPurchaseConfirmModal({
          quantity: maxQty,
          totalCost: maxTotal,
          message: `You're about to spend all of your money on this item (${maxQty}×).`,
        }).then((confirmed) => {
          maxConfirmOpen = false;
          if (!confirmed || settled) return;
          selectedQuantity = maxQty;
          syncQuantityUi();
          // Complete the purchase at max quantity (nested Purchase confirmed the spend).
          void onOk();
        });
      });
    }
    
    if (isCostedAction) {
      const costContainer = document.createElement('div');
      costContainer.className = 'modal-cost-display';
      costContainer.style.cssText =
        'display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 12px; margin-bottom: 8px;';

      if (costLabel && String(costLabel).trim()) {
        const labelSpan = document.createElement('span');
        labelSpan.textContent = `${String(costLabel).trim()}:`;
        labelSpan.style.cssText = 'color: #00FF88; font-size: 36px; font-weight: bold;';
        costContainer.appendChild(labelSpan);
      }

      const currencyIcon = document.createElement('img');
      currencyIcon.src = 'assets/images/misc/total_earned.png';
      currencyIcon.style.cssText = 'width: 40px; height: auto; image-rendering: crisp-edges;';

      amountSpan = document.createElement('span');
      amountSpan.className = 'modal-cost-amount';
      amountSpan.textContent = enableQuantity
        ? formatPurchaseCostLabel(unitCost, selectedQuantity, currentTotalCost, isFlatPricing)
        : `$${cost}`;
      amountSpan.style.cssText = 'color: #00FF88; font-size: 36px; font-weight: bold;';

      costContainer.appendChild(currencyIcon);
      costContainer.appendChild(amountSpan);

      // Keep order: item row (icon × qty) → message → cost
      msgEl.parentNode.insertBefore(costContainer, msgEl.nextSibling);
    }

    if (enableQuantity) {
      syncQuantityUi();
    }
    
    // If confirmText is "Purchase", add the total_earned.png image to the left
    if (isPurchase) {
      okBtn.innerHTML = '';
      const img = document.createElement('img');
      img.src = 'assets/images/misc/total_earned.png';
      img.style.cssText = 'margin-right: 8px;';
      okBtn.appendChild(img);
      const textSpan = document.createElement('span');
      textSpan.textContent = confirmText;
      okBtn.appendChild(textSpan);
    } else if (confirmButtonContent instanceof Node) {
      okBtn.replaceChildren(confirmButtonContent);
    } else if (confirmButtonIcon) {
      okBtn.innerHTML = '';
      const img = document.createElement('img');
      img.src = confirmButtonIcon;
      img.style.cssText = 'margin-right: 8px; width: 36px; height: 36px; object-fit: contain;';
      okBtn.appendChild(img);
      const textSpan = document.createElement('span');
      textSpan.textContent = confirmText;
      okBtn.appendChild(textSpan);
    } else {
      okBtn.textContent = confirmText;
    }
    
    const extraLabel = extraConfirmText != null ? String(extraConfirmText).trim() : '';
    cancelBtn.textContent = cancelText;
    if (hideCancel) {
      cancelBtn.style.display = 'none';
      if (choicesRow && !extraLabel) choicesRow.classList.add('modal-choices-single');
    } else {
      cancelBtn.style.display = '';
      if (choicesRow) choicesRow.classList.remove('modal-choices-single');
    }
    if (muteCancelClickSfx) {
      cancelBtn.setAttribute('data-no-click-sfx', '1');
    } else {
      cancelBtn.removeAttribute('data-no-click-sfx');
    }
    
    // Update confirm button class
    okBtn.className = `choice-btn cta-button ${confirmButtonClass}`;
    if (enableQuantity) {
      // Re-apply disabled styling after class reset
      syncQuantityUi();
    } else {
      okBtn.disabled = false;
      okBtn.classList.remove('is-disabled');
      okBtn.style.opacity = '';
      okBtn.style.pointerEvents = '';
    }

    let extraBtn = null;
    if (extraLabel && choicesRow) {
      extraBtn = document.createElement('button');
      extraBtn.type = 'button';
      extraBtn.id = 'confirmExtraBtn';
      extraBtn.className = `choice-btn cta-button ${extraConfirmButtonClass} modal-extra-confirm-btn`;
      if (extraConfirmButtonContent instanceof Node) {
        extraBtn.replaceChildren(extraConfirmButtonContent);
      } else if (extraConfirmButtonIcon) {
        extraBtn.innerHTML = '';
        const img = document.createElement('img');
        img.src = extraConfirmButtonIcon;
        img.alt = '';
        img.style.cssText = 'margin-right: 8px; width: 28px; height: 28px; object-fit: contain; image-rendering: pixelated;';
        extraBtn.appendChild(img);
        const textSpan = document.createElement('span');
        textSpan.textContent = extraLabel;
        extraBtn.appendChild(textSpan);
      } else {
        extraBtn.textContent = extraLabel;
      }
      if (extraConfirmBeforePrimary) {
        choicesRow.insertBefore(extraBtn, okBtn);
      } else {
        choicesRow.appendChild(extraBtn);
      }
      if (cancelBelowActions) {
        choicesRow.classList.add('modal-choices-cancel-below');
        overlay.classList.add('confirm-modal-compact');
      } else {
        choicesRow.classList.remove('modal-choices-single');
        choicesRow.classList.add('modal-choices-triple');
      }
    }
    if (stackChoicesVertical && choicesRow) {
      choicesRow.classList.add('modal-choices-stacked');
      overlay.classList.add('confirm-modal-compact');
    }
    
    // Set dark overlay background and pointer events like other modals
    overlay.style.background = 'rgba(0, 0, 0, 0.85)';
    overlay.style.pointerEvents = 'auto';
    const modalInner = overlay.querySelector('.modal');
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
    }

    // Shop purchase/upgrade confirms — pin dialog toward viewport right (CSS .confirm-modal-purchase)
    const useRightPinLayout = isPurchase || isUpgrade || isCostedAction || pinDialogRight;
    if (useRightPinLayout) {
      overlay.classList.add('confirm-modal-purchase');
      if (isPurchase) overlay.dataset.confirmModalKind = 'purchase';
      else if (isUpgrade) overlay.dataset.confirmModalKind = 'upgrade';
      else if (isCostedAction) overlay.dataset.confirmModalKind = 'costed';
      else delete overlay.dataset.confirmModalKind;
    } else {
      delete overlay.dataset.confirmModalKind;
    }

    // Show modal (CSS centers via flex when 'active')
    const extraAdd = [];
    if (aboveTutorial) extraAdd.push('confirm-modal-above-tutorial');
    if (overlayClass) extraAdd.push(overlayClass);
    if (isTowerPurchaseConfirmIcon) extraAdd.push('confirm-modal-tower-purchase');
    openModalOverlay(overlay, { extraAdd });

    let settled = false;

    const detachHandlers = () => {
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      extraBtn?.removeEventListener('click', onExtra);
      overlay.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeyDown);
    };

    /** Await close animation so a follow-up showConfirmModal on the same overlay is not dismissed by this close. */
    const cleanup = async () => {
      const extraRemove = [
        'confirm-modal-above-tutorial',
        'confirm-modal-purchase',
        'confirm-modal-compact',
        'confirm-modal-tower-purchase',
      ];
      if (overlayClass) extraRemove.push(overlayClass);
      await closeModalOverlay(overlay, {
        extraRemove,
        onDone: () => {
          delete overlay.dataset.confirmModalKind;
          cancelBtn.removeAttribute('data-no-click-sfx');
          cancelBtn.style.display = '';
          okBtn.disabled = false;
          okBtn.classList.remove('is-disabled');
          okBtn.style.opacity = '';
          okBtn.style.pointerEvents = '';
          titleEl.style.color = '';
          extraBtn?.remove();
          extraBtn = null;
          msgEl.parentNode.querySelector('.modal-purchase-item-row')?.remove();
          msgEl.parentNode.querySelector('.modal-quantity-selector')?.remove();
          if (choicesRow) {
            choicesRow.classList.remove('modal-choices-single');
            choicesRow.classList.remove('modal-choices-triple');
            choicesRow.classList.remove('modal-choices-cancel-below');
            choicesRow.classList.remove('modal-choices-stacked');
          }
          if (messageIsHtml) {
            msgEl.innerHTML = '';
          }
        },
      });
    };

    const onKeyDown = (e) => {
      if (maxConfirmOpen) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        onOk();
      } else if (e.key === 'ArrowUp' && enableQuantity) {
        e.preventDefault();
        if (e.shiftKey) qtyUp5Btn?.click();
        else qtyUpBtn?.click();
      } else if (e.key === 'ArrowDown' && enableQuantity) {
        e.preventDefault();
        if (e.shiftKey) qtyDown5Btn?.click();
        else qtyDownBtn?.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (hideCancel) {
          onOk();
        } else {
          onCancel();
        }
      }
    };

    const onOk = async () => {
      if (settled || maxConfirmOpen) return;
      if (enableQuantity && selectedQuantity <= 0) return;
      settled = true;
      detachHandlers();

      if (typeof window !== 'undefined' && window.AudioManager) {
        if (isPurchase || (isCostedAction && !isCurrencyGain)) {
          window.AudioManager.playSFX('purchase');
        } else {
          window.AudioManager.playSFX('confirm');
        }
      }
      
      if (isCostedAction && !skipCurrencyFloat) {
        const costContainer = msgEl.parentNode.querySelector('.modal-cost-display');
        const floatAmount = enableQuantity ? currentTotalCost : cost;
        if (currencyFloatDirection === 'gain') {
          if (costContainer) {
            createModalFloatingText(costContainer, `+$${floatAmount}`, '#00FF88', 48, 1.6875, 40, -45);
          }
        } else {
          floatCurrencySpend(floatAmount, costContainer);
        }
      }
      
      await cleanup();
      // Quantity purchases resolve to the selected count; all other confirms resolve true/false.
      resolve(enableQuantity ? selectedQuantity : true);
    };
    const onCancel = async () => {
      if (settled || maxConfirmOpen) return;
      settled = true;
      detachHandlers();
      await cleanup();
      resolve(false);
    };
    const onExtra = async () => {
      if (settled || maxConfirmOpen || !extraBtn) return;
      settled = true;
      detachHandlers();
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('confirm');
      }
      await cleanup();
      resolve(extraConfirmValue);
    };
    const onBackdrop = (e) => {
      if (e.target === overlay) {
        if (hideCancel) {
          onOk();
        } else {
          onCancel();
        }
      }
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    extraBtn?.addEventListener('click', onExtra);
    overlay.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeyDown);
  });
}

const RENAME_MODAL_DEFAULTS = {
  title: 'Rename Save',
  subtitle: 'Enter a new name:',
  confirmText: 'Rename',
};

/**
 * Show a custom rename modal prompt
 * @param {string} currentName - Current name to display
 * @param {string} title - Modal title (optional)
 * @param {{ subtitle?: string, confirmText?: string, hideCancel?: boolean, placeholder?: string, maxLength?: number }} [options]
 * @returns {Promise<string|null>} The new name or null if cancelled
 */
export function showRenameModal(currentName = '', title = RENAME_MODAL_DEFAULTS.title, options = {}) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('renameModal');
    const titleEl = document.getElementById('renameTitle');
    const subtitleEl = document.getElementById('renameSubtitle');
    const inputEl = document.getElementById('renameInput');
    const okBtn = document.getElementById('renameOkBtn');
    const cancelBtn = document.getElementById('renameCancelBtn');
    const choicesRow = overlay?.querySelector('.modal-choices');

    if (!overlay || !titleEl || !inputEl || !okBtn || !cancelBtn) {
      // Fallback: use browser prompt if modal elements are missing
      const result = prompt(title, currentName);
      resolve(result && result.trim() ? result.trim() : null);
      return;
    }

    const subtitleProvided = Object.prototype.hasOwnProperty.call(options, 'subtitle');
    const subtitle = subtitleProvided ? options.subtitle : RENAME_MODAL_DEFAULTS.subtitle;
    const confirmText = options.confirmText ?? RENAME_MODAL_DEFAULTS.confirmText;
    const hideCancel = options.hideCancel === true;
    const placeholder = options.placeholder ?? 'Save name';
    const maxLength = Math.max(1, Math.floor(Number(options.maxLength) || 50));

    // Set content
    titleEl.textContent = title;
    if (subtitleEl) {
      if (subtitle) {
        subtitleEl.textContent = subtitle;
        subtitleEl.style.display = '';
      } else {
        subtitleEl.style.display = 'none';
      }
    }
    okBtn.textContent = confirmText;
    inputEl.value = currentName;
    inputEl.placeholder = placeholder;
    inputEl.maxLength = maxLength;
    if (hideCancel) {
      cancelBtn.style.display = 'none';
      choicesRow?.classList.add('modal-choices-single');
    } else {
      cancelBtn.style.display = '';
      choicesRow?.classList.remove('modal-choices-single');
    }
    inputEl.focus();
    inputEl.select(); // Select all text for easy editing

    // Set dark overlay background and pointer events like other modals
    overlay.style.background = 'rgba(0, 0, 0, 0.85)';
    overlay.style.pointerEvents = 'auto';
    const modalInner = overlay.querySelector('.modal');
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
    }

    // Show modal
    openModalOverlay(overlay);

    // Handlers
    const cleanup = () => {
      closeModalOverlay(overlay, {
        onDone: () => {
          titleEl.textContent = RENAME_MODAL_DEFAULTS.title;
          if (subtitleEl) {
            subtitleEl.textContent = RENAME_MODAL_DEFAULTS.subtitle;
            subtitleEl.style.display = '';
          }
          okBtn.textContent = RENAME_MODAL_DEFAULTS.confirmText;
          inputEl.placeholder = 'Save name';
          inputEl.maxLength = 50;
          cancelBtn.style.display = '';
          choicesRow?.classList.remove('modal-choices-single');
          okBtn.removeEventListener('click', onOk);
          cancelBtn.removeEventListener('click', onCancel);
          overlay.removeEventListener('click', onBackdrop);
          inputEl.removeEventListener('keydown', onKeyDown);
        },
      });
    };

    const onOk = () => {
      if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('confirm');
      const newName = inputEl.value.trim();
      cleanup();
      resolve(newName || null);
    };

    const onCancel = () => {
      cleanup();
      resolve(null);
    };

    const onBackdrop = (e) => {
      if (e.target === overlay) {
        if (hideCancel) return;
        onCancel();
      }
    };

    const onKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onOk();
      } else if (e.key === 'Escape') {
        if (hideCancel) return;
        e.preventDefault();
        onCancel();
      }
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onBackdrop);
    inputEl.addEventListener('keydown', onKeyDown);
  });
}

/** Red spend-float color (shop confirms, bundle receipts, HUD spends). */
export const CURRENCY_SPEND_FLOAT_COLOR = '#FF3963';

/**
 * Red −$N float for money leaving the player. Prefers the given anchor, then HUD currency.
 * @param {number} amount
 * @param {HTMLElement|null} [targetElement]
 */
export function floatCurrencySpend(amount, targetElement = null) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0) return;
  const target =
    targetElement ||
    document.getElementById('overlayCurrency') ||
    document.getElementById('floatingCurrency') ||
    document.getElementById('playerCurrency');
  if (!target) return;
  createModalFloatingText(target, `-$${n}`, CURRENCY_SPEND_FLOAT_COLOR, 32, 1.5, 50, -20);
}

/**
 * Create a floating text animation in a modal (similar to XP notifications on canvas)
 * @param {HTMLElement} targetElement - Element to position the floating text above
 * @param {string} text - Text to display
 * @param {string} color - Text color (e.g., '#FF3963')
 * @param {number} fontSize - Font size in pixels (default: 16)
 * @param {number} duration - Duration in seconds (default: 1.5)
 * @param {number} floatDistance - Distance to float up in pixels (default: 40)
 * @param {number} startOffsetY - Starting Y offset in pixels (default: 0, negative values move up)
 */
export function createModalFloatingText(targetElement, text, color, fontSize = 16, duration = 1.5, floatDistance = 40, startOffsetY = 0) {
  if (!targetElement) return;
  
  // Create floating text element
  const floatingText = document.createElement('div');
  floatingText.textContent = text;
  
  // Get position relative to target element using viewport coordinates
  const targetRect = targetElement.getBoundingClientRect();
  
  // Find modal container (overlay or modal itself)
  const modal = targetElement.closest('.modal-overlay') || targetElement.closest('.modal');
  
  // Use fixed positioning for viewport-relative positioning (works with modals)
  const startX = targetRect.left + (targetRect.width / 2); // Center horizontally
  const startY = targetRect.top + startOffsetY; // Start at top of target, with optional offset
  
  // Calculate timing: opacity stays at 1 for first half, fades in second half
  const fadeStartDelay = duration / 2; // Start fading at halfway point
  const fadeDuration = duration / 2; // Fade duration is second half
  const strokePx = Math.max(2, Math.round(Number(fontSize) * 0.1));
  
  floatingText.style.cssText = `
    position: fixed;
    left: ${startX}px;
    top: ${startY}px;
    color: ${color};
    font-size: ${fontSize}px;
    font-weight: 400;
    font-family: "Luckiest Guy", Impact, sans-serif;
    line-height: 1;
    letter-spacing: 0.03em;
    -webkit-text-stroke: ${strokePx}px rgba(0, 0, 0, 0.9);
    paint-order: stroke fill;
    text-shadow: 0 2px 0 rgba(0, 0, 0, 0.55);
    pointer-events: none;
    white-space: nowrap;
    z-index: 100500;
    opacity: 1;
    transform: translate(-50%, 0);
    transition: transform ${duration}s ease-out, opacity ${fadeDuration}s ease-out ${fadeStartDelay}s;
  `;
  
  // Append to document body (fixed positioning doesn't need parent container context)
  document.body.appendChild(floatingText);
  
  // Trigger animation on next frame
  requestAnimationFrame(() => {
    floatingText.style.transform = `translate(-50%, -${floatDistance}px)`;
    floatingText.style.opacity = '0';
  });
  
  // Remove element after animation completes
  setTimeout(() => {
    if (floatingText.parentNode) {
      floatingText.parentNode.removeChild(floatingText);
    }
  }, duration * 1000 + 100); // Add small buffer
}

/**
 * Floating image up + fade (same timing/feel as createModalFloatingText for wave-complete rewards).
 * @param {HTMLElement} targetElement - Element used to anchor the start position (center-top)
 * @param {string} imageSrc - URL for the floating image
 * @param {number} imageHeightPx
 * @param {number} duration - Total seconds (default matches typical wave-complete text)
 * @param {number} floatDistance - Pixels to float upward
 * @param {number} startOffsetY - Extra Y offset from target top (negative = higher)
 */
export function createModalFloatingImage(
  targetElement,
  imageSrc,
  imageHeightPx = 52,
  duration = 1.6875,
  floatDistance = 40,
  startOffsetY = -45
) {
  if (!targetElement) return;

  const img = document.createElement('img');
  img.src = imageSrc;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');

  const targetRect = targetElement.getBoundingClientRect();
  const startX = targetRect.left + targetRect.width / 2;
  const startY = targetRect.top + startOffsetY;

  const fadeStartDelay = duration / 2;
  const fadeDuration = duration / 2;

  const smoothCollectible = /\/items\/|\/power_ups\/|\/artifacts\//.test(imageSrc);
  if (smoothCollectible) {
    img.classList.add('collectible-sprite-smooth');
  }

  img.style.cssText = `
    position: fixed;
    left: ${startX}px;
    top: ${startY}px;
    height: ${imageHeightPx}px;
    width: auto;
    max-width: 90vw;
    object-fit: contain;
    ${smoothCollectible ? '' : 'image-rendering: pixelated;'}
    pointer-events: none;
    z-index: 100500;
    opacity: 1;
    transform: translate(-50%, 0);
    transition: transform ${duration}s ease-out, opacity ${fadeDuration}s ease-out ${fadeStartDelay}s;
  `;

  document.body.appendChild(img);

  requestAnimationFrame(() => {
    img.style.transform = `translate(-50%, -${floatDistance}px)`;
    img.style.opacity = '0';
  });

  setTimeout(() => {
    if (img.parentNode) {
      img.parentNode.removeChild(img);
    }
  }, duration * 1000 + 100);
}

/** Backdrop fade duration (ms) — keep in sync with style.css game-modal-* rules */
export const MODAL_TRANSITION_MS = 285;

/** Content fade durations (ms) — keep in sync with gameModalContentFade* in style.css */
export const MODAL_CONTENT_FADE_IN_MS = 338;
export const MODAL_CONTENT_FADE_OUT_MS = 263;

/** Story panel crossfade uses the same content fade timings as modal crossfades */
export const STORY_PANEL_FADE_IN_MS = MODAL_CONTENT_FADE_IN_MS;
export const STORY_PANEL_FADE_OUT_MS = MODAL_CONTENT_FADE_OUT_MS;

/**
 * @returns {boolean}
 */
export function prefersReducedModalMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

/**
 * @param {HTMLElement | null | undefined} overlayEl
 */
export function playModalEnterAnimation(overlayEl) {
  if (!overlayEl?.classList?.contains('modal-overlay')) return;
  overlayEl.classList.remove('game-modal-exit');
  overlayEl.classList.remove('game-modal-enter');
  void overlayEl.offsetWidth;
  overlayEl.classList.add('game-modal-enter');
}

/** @deprecated Use playModalEnterAnimation */
export const playGameModalEnterAnimation = playModalEnterAnimation;

/**
 * @param {HTMLElement | null | undefined} overlayEl
 * @param {{ extraAdd?: string[], pointerEvents?: string | false, skipEnterAnimation?: boolean }} [options]
 */
export function openModalOverlay(overlayEl, options = {}) {
  if (!overlayEl) return;
  const { extraAdd = [], pointerEvents = 'auto', skipEnterAnimation = false } = options;
  overlayEl.classList.add('active', ...extraAdd);
  if (pointerEvents !== false) {
    overlayEl.style.pointerEvents = pointerEvents === true ? 'auto' : pointerEvents;
  }
  if (!skipEnterAnimation) {
    playModalEnterAnimation(overlayEl);
  }
}

/**
 * Fade out then hide a full-screen modal overlay.
 * @param {HTMLElement | null | undefined} overlayEl
 * @param {{ extraRemove?: string[], onDone?: (() => void) | null, skipAnimation?: boolean, clearPointerEvents?: boolean }} [options]
 * @returns {Promise<void>}
 */
export function closeModalOverlay(overlayEl, options = {}) {
  const {
    extraRemove = [],
    onDone = null,
    skipAnimation = false,
    clearPointerEvents = true,
  } = options;

  const finish = () => {
    if (!overlayEl) {
      onDone?.();
      return;
    }
    overlayEl.classList.remove('active', 'game-modal-enter', 'game-modal-exit', ...extraRemove);
    if (clearPointerEvents) overlayEl.style.pointerEvents = '';
    onDone?.();
  };

  if (!overlayEl) {
    finish();
    return Promise.resolve();
  }

  const shouldAnimate =
    !skipAnimation &&
    !prefersReducedModalMotion() &&
    overlayEl.classList.contains('active') &&
    !overlayEl.classList.contains('game-modal-exit');

  if (!shouldAnimate) {
    finish();
    return Promise.resolve();
  }

  overlayEl.classList.remove('game-modal-enter');
  overlayEl.classList.add('game-modal-exit');
  overlayEl.style.pointerEvents = 'none';

  return new Promise((resolve) => {
    window.setTimeout(() => {
      finish();
      resolve();
    }, MODAL_TRANSITION_MS);
  });
}

/**
 * Open the next full-screen modal while fading out the current one (no gap showing the map).
 * `openNext` must synchronously show the incoming overlay (active + enter animation).
 * @param {HTMLElement | null | undefined} fromEl
 * @param {() => void} openNext
 * @param {{ toEl?: HTMLElement | null, extraRemoveFrom?: string[], onDone?: (() => void) | null }} [options]
 */
export function crossfadeModalOverlays(fromEl, openNext, options = {}) {
  const { toEl = null, extraRemoveFrom = [], onDone = null } = options;
  const finishFrom = () => {
    if (fromEl) {
      fromEl.classList.remove('active', 'game-modal-enter', 'game-modal-exit', ...extraRemoveFrom);
      fromEl.style.pointerEvents = '';
      fromEl.style.zIndex = '';
    }
    if (toEl) toEl.style.zIndex = '';
    onDone?.();
  };

  openNext?.();

  if (!fromEl?.classList.contains('active')) {
    finishFrom();
    return Promise.resolve();
  }

  if (prefersReducedModalMotion()) {
    finishFrom();
    return Promise.resolve();
  }

  if (toEl) {
    const readZ = (el) => {
      const z = Number.parseInt(window.getComputedStyle(el).zIndex, 10);
      return Number.isFinite(z) ? z : 0;
    };
    const stackBase = Math.max(readZ(fromEl), readZ(toEl), 1000);
    toEl.style.zIndex = String(stackBase);
    fromEl.style.zIndex = String(stackBase + 1);
  }

  fromEl.classList.remove('game-modal-enter');
  fromEl.classList.add('game-modal-exit');
  fromEl.style.pointerEvents = 'none';

  return new Promise((resolve) => {
    window.setTimeout(() => {
      finishFrom();
      resolve();
    }, MODAL_TRANSITION_MS);
  });
}

/** Direct children that participate in same-overlay content crossfades */
function getModalShellSwapTargets(overlayEl) {
  if (!overlayEl) return [];
  return Array.from(
    overlayEl.querySelectorAll(
      ':scope > .modal, :scope > .wave-complete-hero-graphic:not(.modal-shell-persist), :scope > .character-speech-bubble:not(.modal-shell-persist)'
    )
  );
}

/** Clear animation classes and inline styles left by shell swap fades. */
export function clearModalShellSwapAnimationState(overlayEl) {
  if (!overlayEl) return;
  overlayEl.classList.remove('game-modal-shell-swap-out', 'game-modal-shell-swap-in');
  getModalShellSwapTargets(overlayEl).forEach((el) => {
    const isPersist = el.classList.contains('modal-shell-persist');
    el.style.removeProperty('animation');
    if (!isPersist) {
      // swap-in prep may set inline opacity: 0; restore visible baseline for modal shell only.
      el.style.opacity = '1';
      el.style.removeProperty('transform');
    } else {
      // Hero portrait: never leave inline opacity/transform — CSS classes own layout.
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
    }
  });
}

/**
 * Crossfade modal content inside an already-open overlay (backdrop stays opaque).
 * @param {HTMLElement | null | undefined} overlayEl
 * @param {() => void} swapContent
 * @param {{ onDone?: (() => void) | null }} [options]
 * @returns {Promise<void>}
 */
export function crossfadeModalShellContent(overlayEl, swapContent, options = {}) {
  const { onDone = null } = options;

  if (!overlayEl?.classList.contains('active')) {
    swapContent?.();
    clearModalShellSwapAnimationState(overlayEl);
    onDone?.();
    return Promise.resolve();
  }

  if (prefersReducedModalMotion()) {
    swapContent?.();
    clearModalShellSwapAnimationState(overlayEl);
    onDone?.();
    return Promise.resolve();
  }

  overlayEl.classList.remove('game-modal-enter', 'game-modal-exit', 'game-modal-shell-swap-in');
  overlayEl.classList.add('game-modal-shell-swap-out');
  overlayEl.style.pointerEvents = 'none';

  return new Promise((resolve) => {
    window.setTimeout(() => {
      overlayEl.classList.remove('game-modal-shell-swap-out');

      // swap-out ends at opacity: 0 (forwards); clear residue before rebuilding DOM.
      getModalShellSwapTargets(overlayEl).forEach((el) => {
        const isPersist = el.classList.contains('modal-shell-persist');
        el.style.animation = 'none';
        if (!isPersist) {
          el.style.opacity = '1';
          el.style.transform = 'none';
        }
      });
      void overlayEl.offsetWidth;
      getModalShellSwapTargets(overlayEl).forEach((el) => {
        el.style.removeProperty('animation');
        if (!el.classList.contains('modal-shell-persist')) {
          el.style.removeProperty('opacity');
          el.style.removeProperty('transform');
        } else {
          el.style.removeProperty('opacity');
          el.style.removeProperty('transform');
        }
      });

      swapContent?.();

      void overlayEl.offsetWidth;
      overlayEl.classList.add('game-modal-shell-swap-in');
      overlayEl.style.pointerEvents = 'auto';

      window.setTimeout(() => {
        clearModalShellSwapAnimationState(overlayEl);
        onDone?.();
        resolve();
      }, MODAL_CONTENT_FADE_IN_MS);
    }, MODAL_CONTENT_FADE_OUT_MS);
  });
}

