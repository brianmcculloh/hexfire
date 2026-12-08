import { closeModalOverlay, openModalOverlay } from './modal.js';
import { openAchievementsModal } from '../systems/achievementSystem.js';
import { openMapProgressionModal } from './mapProgressionUI.js';
import { openSpecialtyModal } from './specialtyUI.js';
import { openTowerStatsModal } from './towerStatsUI.js';
import { handleOpenAccoladesFromCollection } from './awardRedemptionUI.js';

const MENU_HUB_MODAL_IDS = [
  'menuCompeteHubModal',
  'menuNewGameHubModal',
  'menuCollectionHubModal',
  'menuOptionsHubModal',
  'menuSupportHubModal',
];

function wireHub(modalId, openBtnId, closeBtnId, beforeOpen) {
  const modal = document.getElementById(modalId);
  const openBtn = openBtnId ? document.getElementById(openBtnId) : null;
  const closeBtn = document.getElementById(closeBtnId);
  if (openBtn && openBtn.dataset.menuHubBound !== '1') {
    openBtn.dataset.menuHubBound = '1';
    openBtn.addEventListener('click', () => {
      beforeOpen?.();
      if (modal) openModalOverlay(modal);
    });
  }
  if (closeBtn && closeBtn.dataset.menuHubBound !== '1') {
    closeBtn.dataset.menuHubBound = '1';
    closeBtn.addEventListener('click', () => {
      if (modal) closeModalOverlay(modal);
    });
  }
  if (modal && modal.dataset.menuHubBackdropBound !== '1') {
    modal.dataset.menuHubBackdropBound = '1';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModalOverlay(modal);
    });
  }
}

export function syncMenuHubSplashButtons(_fromMenu) {
  /* Splash button visibility is handled in openSplashScreen / updateContinueRunButton. */
}

export function closeAllMenuHubModals() {
  MENU_HUB_MODAL_IDS.forEach((id) => {
    const el = document.getElementById(id);
    if (el?.classList.contains('active')) closeModalOverlay(el);
  });
}

export function openMenuNewGameHub() {
  const modal = document.getElementById('menuNewGameHubModal');
  if (modal) openModalOverlay(modal);
}

export function closeMenuNewGameHub() {
  const modal = document.getElementById('menuNewGameHubModal');
  if (modal) closeModalOverlay(modal);
}

export function wireMenuHubs(gameState, {
  openSettingsModalInner,
  openControlsModal,
  openFeedbackModal,
  refreshChallengeMenuStatus,
}) {
  wireHub('menuCompeteHubModal', 'splashCompeteHubBtn', 'closeMenuCompeteHubBtn', () => {
    void refreshChallengeMenuStatus?.();
  });
  wireHub('menuNewGameHubModal', null, 'closeMenuNewGameHubBtn');
  wireHub('menuCollectionHubModal', 'splashCollectionHubBtn', 'closeMenuCollectionHubBtn');
  wireHub('menuOptionsHubModal', 'splashOptionsHubBtn', 'closeMenuOptionsHubBtn');
  wireHub('menuSupportHubModal', 'hubOpenSupportBtn', 'closeMenuSupportHubBtn');

  const hubOpenSettingsBtn = document.getElementById('hubOpenSettingsBtn');
  if (hubOpenSettingsBtn && hubOpenSettingsBtn.dataset.menuHubBound !== '1') {
    hubOpenSettingsBtn.dataset.menuHubBound = '1';
    hubOpenSettingsBtn.addEventListener('click', () => openSettingsModalInner());
  }
  const hubOpenControlsBtn = document.getElementById('hubOpenControlsBtn');
  if (hubOpenControlsBtn && hubOpenControlsBtn.dataset.menuHubBound !== '1') {
    hubOpenControlsBtn.dataset.menuHubBound = '1';
    hubOpenControlsBtn.addEventListener('click', () => openControlsModal());
  }
  const hubOpenFeedbackBtn = document.getElementById('hubOpenFeedbackBtn');
  if (hubOpenFeedbackBtn && hubOpenFeedbackBtn.dataset.menuHubBound !== '1') {
    hubOpenFeedbackBtn.dataset.menuHubBound = '1';
    hubOpenFeedbackBtn.addEventListener('click', () => openFeedbackModal());
  }

  const hubOpenAchievementsBtn = document.getElementById('hubOpenAchievementsBtn');
  if (hubOpenAchievementsBtn && hubOpenAchievementsBtn.dataset.menuHubBound !== '1') {
    hubOpenAchievementsBtn.dataset.menuHubBound = '1';
    hubOpenAchievementsBtn.addEventListener('click', () => {
      if (window.AudioManager) window.AudioManager.playSFX('button1');
      openAchievementsModal();
    });
  }

  const hubOpenTowerStatsBtn = document.getElementById('hubOpenTowerStatsBtn');
  if (hubOpenTowerStatsBtn && hubOpenTowerStatsBtn.dataset.menuHubBound !== '1') {
    hubOpenTowerStatsBtn.dataset.menuHubBound = '1';
    hubOpenTowerStatsBtn.addEventListener('click', () => openTowerStatsModal(gameState));
  }

  const hubOpenMapProgressionBtn = document.getElementById('hubOpenMapProgressionBtn');
  if (hubOpenMapProgressionBtn && hubOpenMapProgressionBtn.dataset.menuHubBound !== '1') {
    hubOpenMapProgressionBtn.dataset.menuHubBound = '1';
    hubOpenMapProgressionBtn.addEventListener('click', () => {
      openMapProgressionModal(gameState, { mode: 'review' });
    });
  }

  const hubOpenSpecialtyBtn = document.getElementById('hubOpenSpecialtyBtn');
  if (hubOpenSpecialtyBtn && hubOpenSpecialtyBtn.dataset.menuHubBound !== '1') {
    hubOpenSpecialtyBtn.dataset.menuHubBound = '1';
    hubOpenSpecialtyBtn.addEventListener('click', () => openSpecialtyModal(gameState));
  }

  const hubOpenAccoladesBtn = document.getElementById('hubOpenAccoladesBtn');
  if (hubOpenAccoladesBtn && hubOpenAccoladesBtn.dataset.menuHubBound !== '1') {
    hubOpenAccoladesBtn.dataset.menuHubBound = '1';
    hubOpenAccoladesBtn.addEventListener('click', () => handleOpenAccoladesFromCollection(gameState));
  }
}