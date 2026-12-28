/**
 * RPN Calculator UI Controller (Responsive, Tactile & Monetization-Ready)
 * Synthesizes principles from Refactoring UI & Designing Interfaces:
 * - Full state persistence (stack, Last X, undo/redo, calculation tape)
 * - Capacitor Native Haptics + Web Audio API mechanical key-click synthesizer
 * - X/Y/Z/T register visual hierarchy & direct manipulation (click-to-copy, double-click-to-push)
 * - Command & Physical Constants Palette (⌘K)
 * - Native vs. Web funnel detection
 */

const MONETIZATION_CONFIG = {
    enabled: true,
    enforceProGate: true, // Free Core + 5 preview uses per Pro solver; Pro removes ads & unlocks unlimited
    priceDisplay: '$1.99',
    proProductId: 'com.karlkue.rpncalc.pro.lifetime',
    checkoutUrl: '', // Configured via billing.js (Dodo Payments cohorts)
    iosAppStoreUrl: '', // Gate 2: populated once Apple Developer account ships
    googlePlayUrl: '', // Gate 1: populated once Google Play ships
    supportTipUrl: 'https://buymeacoffee.com/karlkue',
    trialUsesPerFeature: 5
};

function getActiveCohort() {
    if (typeof window !== 'undefined' && window.RPNBilling && typeof window.RPNBilling.getAssignedCohort === 'function') {
        return window.RPNBilling.getAssignedCohort();
    }
    return { id: 'A', price: 1.99, label: MONETIZATION_CONFIG.priceDisplay, badge: `${MONETIZATION_CONFIG.priceDisplay} LAUNCH` };
}

document.addEventListener('DOMContentLoaded', () => {
    const engine = new RPNCalculatorEngine();

    // Allow bloggers, docs, and educators to embed any calculator cleanly via ?embed=1
    try {
        if (new URLSearchParams(window.location.search).get('embed') === '1') {
            document.body.classList.add('is-embed-widget');
        }
    } catch (e) {}

    // DOM Elements
    const stackBox = document.getElementById('stackBox');
    const stackContainer = document.getElementById('stackContainer');
    const inputDisplay = document.getElementById('display');
    const statusBarText = document.getElementById('statusBarText');
    const telemetryLastX = document.getElementById('telemetryLastX');
    const telemetryDepth = document.getElementById('telemetryDepth');
    const undoHeaderBtn = document.getElementById('undoHeaderBtn');
    const soundToggleBtn = document.getElementById('soundToggleBtn');
    const soundMenuToggle = document.getElementById('soundMenuToggle');

    // Modals
    const logModal = document.getElementById('logModal');
    const logTableBody = document.getElementById('logTableBody');
    const paletteModal = document.getElementById('paletteModal');
    const paletteSearchInput = document.getElementById('paletteSearchInput');
    const paletteList = document.getElementById('paletteList');
    const decimalModal = document.getElementById('decimalModal');
    const decimalInput = document.getElementById('decimalPlacesInput');
    const appStoreModal = document.getElementById('appStoreModal');
    const aboutModal = document.getElementById('aboutModal');
    const unitModal = document.getElementById('unitModal');
    const unitSearchInput = document.getElementById('unitSearchInput');
    const unitCategoryStrip = document.getElementById('unitCategoryStrip');
    const unitList = document.getElementById('unitList');
    const unitCurrentXLabel = document.getElementById('unitCurrentXLabel');
    const unitProHint = document.getElementById('unitProHint');
    const tvmModal = document.getElementById('tvmModal');
    const tvmStatusMsg = document.getElementById('tvmStatusMsg');
    const tvmPyrInput = document.getElementById('tvmPyrInput');
    const registersModal = document.getElementById('registersModal');
    const registersList = document.getElementById('registersList');
    const bitModal = document.getElementById('bitModal');
    const bitGrid = document.getElementById('bitGrid');
    const bitNoteMsg = document.getElementById('bitNoteMsg');
    const bitSignToggleBtn = document.getElementById('bitSignToggleBtn');

    // Menu Checkmark Elements
    const menuDisplayStandard = document.getElementById('menuDisplayStandard');
    const menuDisplayFixed = document.getElementById('menuDisplayFixed');
    const menuDisplayScientific = document.getElementById('menuDisplayScientific');
    const menuDisplayEngineering = document.getElementById('menuDisplayEngineering');
    const menuDisplayGrouped = document.getElementById('menuDisplayGrouped');
    const menuStackUnlimited = document.getElementById('menuStackUnlimited');
    const menuStackXYZT = document.getElementById('menuStackXYZT');

    // Mobile Hardware LCD & Keypad Elements
    const keypadMobile = document.getElementById('keypadMobile');
    const mobileShiftBtn = document.getElementById('mobileShiftBtn');
    const lcdShiftBadge = document.getElementById('lcdShiftBadge');
    const lcdHypBadge = document.getElementById('lcdHypBadge');
    const lcdMemBadge = document.getElementById('lcdMemBadge');
    const lcdAngleBtn = document.getElementById('lcdAngleBtn');
    const lcdBaseBtn = document.getElementById('lcdBaseBtn');
    const lcdWordBtn = document.getElementById('lcdWordBtn');
    const lcdDispBtn = document.getElementById('lcdDispBtn');
    const lcdStackBtn = document.getElementById('lcdStackBtn');
    const lcdToast = document.getElementById('lcdToast');
    const mobileMenuModal = document.getElementById('mobileMenuModal');
    const mobileSoundBtn = document.getElementById('mobileSoundBtn');

    let errorTimeout = null;
    let currentTheme = 'dark';
    let soundEnabled = false;
    let audioCtx = null;
    let deferredInstallPrompt = null;
    let isShiftActive = false;
    let suppressNextClick = false;
    let suppressClickUntil = 0;

    document.addEventListener('click', (e) => {
        if (suppressNextClick && Date.now() < suppressClickUntil) {
            suppressNextClick = false;
            suppressClickUntil = 0;
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    document.addEventListener('pointerdown', () => {
        suppressNextClick = false;
        suppressClickUntil = 0;
    }, true);
    let activeUnitCategory = 'All';
    let tvmIsBegin = false;
    let bitInspectorValue = 0n;

    // Detect Capacitor Native Platform vs Web Browser
    const isNativeApp = Boolean(
        window.Capacitor &&
        typeof window.Capacitor.isNativePlatform === 'function' &&
        window.Capacitor.isNativePlatform()
    );
    if (isNativeApp) {
        document.body.classList.add('is-native-app');
    }

    // Pro Manager (Freemium + One-Time Lifetime Unlock)
    const ProManager = {
        isUnlocked() {
            try {
                if (localStorage.getItem('rpn_pro_unlocked') === '1') return true;
                if (window.RPNBilling && typeof window.RPNBilling.isPro === 'function' && window.RPNBilling.isPro()) {
                    return true;
                }
            } catch (e) {}
            return false;
        },
        getTrialCount(featureKey) {
            try {
                return parseInt(localStorage.getItem(`rpn_trial_${featureKey}`) || '0', 10) || 0;
            } catch (e) {
                return 0;
            }
        },
        consumeUse(featureKey) {
            if (this.isUnlocked() || !MONETIZATION_CONFIG.enforceProGate) return true;
            const used = this.getTrialCount(featureKey);
            if (used >= MONETIZATION_CONFIG.trialUsesPerFeature) {
                const cohort = getActiveCohort();
                if (window.RPNAnalytics) {
                    window.RPNAnalytics.track('trial_exhausted', { feature_key: featureKey, price_cohort: cohort.id, price_usd: cohort.price });
                }
                openProModal();
                showStatus(`Free preview ended — go Ad-Free + Pro (${cohort.label} once)`);
                return false;
            }
            try {
                localStorage.setItem(`rpn_trial_${featureKey}`, String(used + 1));
            } catch (e) {}
            return true;
        },
        unlock(key = 'IAP') {
            try {
                localStorage.setItem('rpn_pro_unlocked', '1');
                localStorage.setItem('rpn_pro_key', key);
            } catch (e) {}
            syncProUI();
        }
    };

    function syncProUI() {
        const unlocked = ProManager.isUnlocked();
        const cohort = getActiveCohort();

        document.body.classList.toggle('is-pro-unlocked', unlocked);

        const promoEls = document.querySelectorAll('.web-only-promo');
        promoEls.forEach(el => {
            el.classList.toggle('promo-hidden', !MONETIZATION_CONFIG.enabled);
        });

        document.querySelectorAll('[data-price-label]').forEach(el => {
            el.textContent = cohort.label;
        });

        const getAppPromoBtn = document.getElementById('getAppPromoBtn');
        if (getAppPromoBtn) {
            getAppPromoBtn.innerHTML = unlocked
                ? '<span class="promo-dot"></span>Pro ✓'
                : '<span class="promo-dot"></span>Get Pro';
        }

        const proPriceBadge = document.getElementById('proPriceBadge');
        if (proPriceBadge) {
            proPriceBadge.textContent = unlocked ? 'ACTIVE ✓' : cohort.badge;
        }

        const proActiveBanner = document.getElementById('proActiveBanner');
        if (proActiveBanner) proActiveBanner.style.display = unlocked ? 'flex' : 'none';

        // Apple App Store Guideline 3.1.1 compliance: strictly hide external license inputs & tip links on native builds
        const nativeActive = isNativeApp || document.body.classList.contains('is-native-app');
        const licenseKeyBox = document.getElementById('licenseKeyBox');
        if (licenseKeyBox) {
            licenseKeyBox.style.display = (unlocked || nativeActive) ? 'none' : 'block';
        }

        const linkTip = document.getElementById('linkSupportTip');
        if (linkTip) {
            if (nativeActive) {
                linkTip.style.display = 'none';
            } else if (MONETIZATION_CONFIG.supportTipUrl) {
                linkTip.href = MONETIZATION_CONFIG.supportTipUrl;
            }
        }

        // Populate #storeCtaGrid dynamically so zero dead placeholder links ever render
        const ctaGrid = document.getElementById('storeCtaGrid');
        if (ctaGrid) {
            ctaGrid.innerHTML = '';
            const ctas = [];
            if (!unlocked && nativeActive && window.RPNBilling && typeof window.RPNBilling.purchasePro === 'function') {
                ctas.push({
                    labelSmall: 'In-App Purchase',
                    labelMain: `Go Ad-Free + Pro (${cohort.label} once)`,
                    icon: '★',
                    action: async () => {
                        const ok = await window.RPNBilling.purchasePro(MONETIZATION_CONFIG.proProductId);
                        if (ok) {
                            ProManager.unlock('STORE_IAP');
                            showStatus('Pro Lifetime unlocked!');
                        }
                    }
                });
            }
            if (!unlocked && !nativeActive) {
                ctas.push({
                    labelSmall: '100% Ad-Free · Pay Once',
                    labelMain: `Unlock Pro (${cohort.label} Launch)`,
                    icon: '★',
                    action: () => {
                        if (window.RPNBilling && typeof window.RPNBilling.startWebCheckout === 'function') {
                            window.RPNBilling.startWebCheckout({ source: 'pro_modal' });
                        }
                    }
                });
                ctas.push({
                    labelSmall: 'Coming Soon · 50% Off',
                    labelMain: 'Desktop Hotkey App',
                    icon: '🖥',
                    action: () => {
                        if (window.RPNSmokeTest && typeof window.RPNSmokeTest.openPaintedDoor === 'function') {
                            window.RPNSmokeTest.openPaintedDoor('desktop_hud_app', 'pro_modal');
                        }
                    }
                });
            }
            if (MONETIZATION_CONFIG.iosAppStoreUrl && !nativeActive) {
                ctas.push({
                    labelSmall: 'Download on the',
                    labelMain: 'App Store (iOS & Mac)',
                    icon: '',
                    href: MONETIZATION_CONFIG.iosAppStoreUrl
                });
            }
            if (MONETIZATION_CONFIG.googlePlayUrl && !nativeActive) {
                ctas.push({
                    labelSmall: 'Get it on',
                    labelMain: 'Google Play',
                    icon: '▶',
                    href: MONETIZATION_CONFIG.googlePlayUrl
                });
            }
            ctaGrid.style.display = ctas.length > 0 ? 'grid' : 'none';
            ctas.forEach(c => {
                if (c.href) {
                    const a = document.createElement('a');
                    a.href = c.href;
                    a.target = '_blank';
                    a.rel = 'noopener';
                    a.className = 'store-badge-btn store-badge-primary';
                    a.innerHTML = `<span class="store-badge-icon">${c.icon}</span><div><small>${c.labelSmall}</small><strong>${c.labelMain}</strong></div>`;
                    ctaGrid.appendChild(a);
                } else if (c.action) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'store-badge-btn store-badge-primary';
                    b.innerHTML = `<span class="store-badge-icon">${c.icon}</span><div><small>${c.labelSmall}</small><strong>${c.labelMain}</strong></div>`;
                    b.addEventListener('click', c.action);
                    ctaGrid.appendChild(b);
                }
            });
        }

        if (!unlocked && !nativeActive && window.RPNBilling && typeof window.RPNBilling.mountAdSlots === 'function') {
            window.RPNBilling.mountAdSlots();
        }
    }

    function openProModal() {
        syncProUI();
        const cohort = getActiveCohort();
        if (window.RPNAnalytics) {
            window.RPNAnalytics.track('paywall_view', { price_cohort: cohort.id, price_usd: cohort.price });
        }
        openModal(appStoreModal);
    }

    if (window.RPNBilling && typeof window.RPNBilling.onUnlock === 'function') {
        window.RPNBilling.onUnlock(() => {
            syncProUI();
            showStatus('RPN Calculator Pro Lifetime activated ✓');
        });
    }

    syncProUI();

    // PWA Install Prompt Capture
    const installPwaBtn = document.getElementById('installPwaBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if (installPwaBtn) installPwaBtn.style.display = 'inline-flex';
    });

    installPwaBtn?.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        installPwaBtn.style.display = 'none';
    });

    // Service Worker Registration for PWA (skip inside Capacitor native shells)
    if ('serviceWorker' in navigator && !isNativeApp) {
        const swPath = (window.RPN_PAGE_PRESET && window.RPN_PAGE_PRESET.basePrefix)
            ? `${window.RPN_PAGE_PRESET.basePrefix}sw.js`
            : './sw.js';
        navigator.serviceWorker.register(swPath).catch(err => {
            console.log('SW registration skipped:', err);
        });
    }

    /**
     * Pre-unlock Web Audio context during direct pointerdown so delayed long-press clicks play on iOS Safari
     */
    function unlockAudioContext() {
        if (!soundEnabled) return;
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return;
            if (!audioCtx) audioCtx = new AudioContextClass();
            if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        } catch (e) {}
    }

    /**
     * Universal clipboard write with fallback for non-HTTPS LAN IPs and mobile webviews
     */
    async function copyToClipboard(text) {
        if (text === undefined || text === null) return false;
        const str = String(text);
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            try {
                await navigator.clipboard.writeText(str);
                return true;
            } catch (e) {}
        }
        try {
            const ta = document.createElement('textarea');
            ta.value = str;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;user-select:text;-webkit-user-select:text;';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            ta.setSelectionRange(0, str.length);
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return ok;
        } catch (e) {
            return false;
        }
    }

    /**
     * Paste one or more newline-separated values onto the RPN stack
     */
    async function pasteToStack(rawOverride = null) {
        let raw = rawOverride;
        if (raw === null) {
            if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
                try {
                    raw = await navigator.clipboard.readText();
                } catch (e) {
                    raw = null;
                }
            }
        }
        if (raw === null || raw === undefined) {
            raw = window.prompt('Paste number (or newline-separated stack values):');
        }
        if (!raw || typeof raw !== 'string' || raw.trim() === '') return false;

        const lines = raw.split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
        const parsedValues = [];
        for (const line of lines) {
            let val = NaN;
            if (/^[-+]?0x[0-9a-f]+$/i.test(line)) {
                try {
                    val = engine.normalizeStackValue(BigInt(line));
                } catch (e) {
                    val = parseInt(line, 16);
                }
            } else {
                const cleaned = line.replace(/^\$/, '').replace(/,/g, '').trim();
                val = engine.parseInput(cleaned);
            }
            if (engine.isValidStackVal(val)) {
                parsedValues.push(val);
            }
        }

        if (parsedValues.length === 0) {
            showStatus('Clipboard does not contain a valid number');
            return false;
        }

        inputDisplay.value = '';
        for (const v of parsedValues) {
            engine.pushValue(v);
            engine.logOperation('PASTE', [], v);
        }
        updateUI();
        if (parsedValues.length === 1) {
            showStatus(`Pasted ${engine.formatNumber(parsedValues[0])} to X`);
        } else {
            showStatus(`Pasted ${parsedValues.length} values to stack`);
        }
        return true;
    }

    /**
     * Synthesize a crisp 4ms HP-style mechanical microswitch click via Web Audio API
     */
    function playMechanicalClick(isAccent = false) {
        if (!soundEnabled) return;
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return;
            if (!audioCtx) audioCtx = new AudioContextClass();
            if (audioCtx.state === 'suspended') audioCtx.resume();

            const now = audioCtx.currentTime;
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(isAccent ? 190 : 240, now);
            osc.frequency.exponentialRampToValueAtTime(55, now + 0.012);

            gain.gain.setValueAtTime(0.08, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);

            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(now);
            osc.stop(now + 0.014);
        } catch (e) {
            // Ignore audio context restrictions
        }
    }

    /**
     * Hybrid Tactile Feedback:
     * 1. Capacitor Native Haptics (iOS Taptic Engine / Android Native Actuator)
     * 2. Web Vibration API (Android Browsers)
     * 3. Optional Web Audio Mechanical Microswitch Click (iOS Safari & Desktop)
     */
    function triggerHaptic(isHeavy = false) {
        playMechanicalClick(isHeavy);

        // 1. Native Capacitor Haptics Bridge
        if (window.Capacitor?.Plugins?.Haptics) {
            try {
                window.Capacitor.Plugins.Haptics.impact({
                    style: isHeavy ? 'MEDIUM' : 'LIGHT'
                });
                return;
            } catch (e) {}
        }

        // 2. Standard Web Vibration Fallback
        if ('vibrate' in navigator) {
            try {
                navigator.vibrate(isHeavy ? 12 : 7);
            } catch (e) {}
        }
    }

    function updateSoundUI() {
        if (soundToggleBtn) {
            soundToggleBtn.textContent = soundEnabled ? '🔊' : '🔇';
            soundToggleBtn.title = `Mechanical Key Click Sound: ${soundEnabled ? 'On' : 'Off'}`;
        }
        if (soundMenuToggle) {
            soundMenuToggle.textContent = `Key Click Sound: ${soundEnabled ? 'On ✓' : 'Off'}`;
        }
        if (mobileSoundBtn) {
            mobileSoundBtn.textContent = `${soundEnabled ? '🔊' : '🔇'} Key Sound: ${soundEnabled ? 'On' : 'Off'}`;
        }
    }

    function toggleSound() {
        soundEnabled = !soundEnabled;
        try {
            localStorage.setItem('rpn_sound', soundEnabled ? '1' : '0');
        } catch (e) {}
        updateSoundUI();
        if (soundEnabled) playMechanicalClick(true);
        showStatus(`Key click sound: ${soundEnabled ? 'Enabled' : 'Muted'}`);
    }

    function setTheme(theme) {
        if (!['dark', 'light', 'classic'].includes(theme)) theme = 'dark';
        currentTheme = theme;
        if (theme === 'dark') {
            document.documentElement.removeAttribute('data-theme');
        } else {
            document.documentElement.setAttribute('data-theme', theme);
        }
        try {
            localStorage.setItem('rpn_theme', theme);
        } catch (e) {}

        const themeMenuDark = document.getElementById('themeMenuDark');
        const themeMenuLight = document.getElementById('themeMenuLight');
        const themeMenuClassic = document.getElementById('themeMenuClassic');

        if (themeMenuDark) themeMenuDark.textContent = 'Theme: Dark Pro' + (theme === 'dark' ? ' ✓' : '');
        if (themeMenuLight) themeMenuLight.textContent = 'Theme: HP 48 Heritage' + (theme === 'light' ? ' ✓' : '');
        if (themeMenuClassic) themeMenuClassic.textContent = 'Theme: Classic 2008' + (theme === 'classic' ? ' ✓' : '');

        document.querySelectorAll('[data-mobile-theme]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mobileTheme === theme);
        });
    }

    function toggleTheme() {
        const order = ['dark', 'light', 'classic'];
        const next = order[(order.indexOf(currentTheme) + 1) % order.length];
        setTheme(next);
        const nameMap = { dark: 'Dark Pro', light: 'HP 48 Heritage', classic: 'Classic 2008' };
        showStatus(`Theme: ${nameMap[next]}`);
    }

    function loadSettingsAndState() {
        try {
            const savedState = localStorage.getItem('rpn_engine_state');
            if (savedState) {
                const parsed = JSON.parse(savedState);
                engine.fromJSON(parsed);
            } else {
                // Legacy individual keys fallback
                const savedBase = localStorage.getItem('rpn_base');
                const savedAngle = localStorage.getItem('rpn_angle');
                const savedDisplay = localStorage.getItem('rpn_display');
                const savedDecimals = localStorage.getItem('rpn_decimals');

                if (savedBase && ['DEC', 'HEX', 'BIN', 'OCT'].includes(savedBase)) engine.numberBase = savedBase;
                if (savedAngle && ['DEG', 'RAD', 'GRAD'].includes(savedAngle)) engine.angleUnit = savedAngle;
                if (savedDisplay && ['Standard', 'Fixed', 'Scientific', 'Engineering', 'Grouped'].includes(savedDisplay)) engine.displayType = savedDisplay;
                if (savedDecimals) {
                    const dec = parseInt(savedDecimals, 10);
                    if (!isNaN(dec) && dec >= 0 && dec <= 15) engine.decimalPlaces = dec;
                }
            }

            const savedTheme = localStorage.getItem('rpn_theme');
            setTheme(savedTheme || 'dark');

            soundEnabled = localStorage.getItem('rpn_sound') === '1';
            updateSoundUI();
        } catch (e) {
            setTheme('dark');
        }
    }

    function persistState() {
        try {
            localStorage.setItem('rpn_engine_state', JSON.stringify(engine.toJSON()));
        } catch (e) {
            // ignore storage quota errors
        }
    }

    const isMobilePortrait = () => window.innerWidth < 600 && window.innerHeight >= window.innerWidth;

    function setShiftActive(active) {
        isShiftActive = Boolean(active);
        keypadMobile?.classList.toggle('shift-active', isShiftActive);
        mobileShiftBtn?.classList.toggle('active', isShiftActive);
        mobileShiftBtn?.setAttribute('aria-pressed', isShiftActive ? 'true' : 'false');
        lcdShiftBadge?.classList.toggle('active', isShiftActive);
    }

    function syncMobileStackRowHeight() {
        if (!stackBox || !stackContainer) return;
        if (isMobilePortrait()) {
            const h = stackContainer.clientHeight;
            if (h > 40) {
                stackBox.style.setProperty('--stack-row-h', `${Math.floor(h / 4)}px`);
            }
        } else {
            stackBox.style.removeProperty('--stack-row-h');
        }
    }

    /**
     * Format traditional RPN register label:
     * Desktop: 1: X, 2: Y, 3: Z, 4: T, 5+: n:
     * Mobile LCD: X:, Y:, Z:, 4:, 5+: n:
     */
    function getRegisterLabel(posFromTop, mobile = false) {
        if (mobile) {
            switch (posFromTop) {
                case 1: return 'X:';
                case 2: return 'Y:';
                case 3: return 'Z:';
                case 4: return engine.stackMode === 'XYZT' ? 'T:' : '4:';
                default: return `${posFromTop}:`;
            }
        }
        switch (posFromTop) {
            case 1: return '1: X';
            case 2: return '2: Y';
            case 3: return '3: Z';
            case 4: return '4: T';
            default: return `${posFromTop}:`;
        }
    }

    function createStackRowElement({ label, displayText, rawVal = null, isX = false, isEditing = false, isPlaceholder = false }) {
        const rowEl = document.createElement('div');
        rowEl.className = 'stack-row'
            + (isX ? ' stack-row-x' : '')
            + (isEditing ? ' stack-row-editing' : '');

        const idxEl = document.createElement('span');
        idxEl.className = 'stack-idx';
        idxEl.textContent = label;

        const valEl = document.createElement('span');
        valEl.className = 'stack-val' + (isPlaceholder ? ' stack-val-placeholder' : '');
        if (isX && displayText.length > 22) {
            valEl.classList.add('stack-val-tiny');
        } else if (isX && displayText.length > 14) {
            valEl.classList.add('stack-val-compact');
        }
        valEl.textContent = displayText;

        if (isEditing) {
            const caret = document.createElement('span');
            caret.className = 'entry-caret';
            caret.setAttribute('aria-hidden', 'true');
            valEl.appendChild(caret);
        }

        rowEl.appendChild(idxEl);
        rowEl.appendChild(valEl);

        if (isX && !isEditing) {
            let xHoldTimer = null;
            let xStartX = 0;
            let xStartY = 0;
            rowEl.addEventListener('contextmenu', (e) => e.preventDefault());
            rowEl.addEventListener('pointerdown', (e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                xStartX = e.clientX;
                xStartY = e.clientY;
                clearTimeout(xHoldTimer);
                xHoldTimer = setTimeout(() => {
                    xHoldTimer = null;
                    suppressNextClick = true;
                    suppressClickUntil = Date.now() + 2000;
                    triggerHaptic(true);
                    pasteToStack();
                }, 450);
            });
            rowEl.addEventListener('pointermove', (e) => {
                if (!xHoldTimer) return;
                if (Math.hypot(e.clientX - xStartX, e.clientY - xStartY) > 12) {
                    clearTimeout(xHoldTimer);
                    xHoldTimer = null;
                }
            });
            const clearXHold = () => {
                if (xHoldTimer) {
                    clearTimeout(xHoldTimer);
                    xHoldTimer = null;
                }
            };
            rowEl.addEventListener('pointerup', clearXHold);
            rowEl.addEventListener('pointercancel', clearXHold);
        }

        if (!isEditing && !isPlaceholder && displayText !== '' && rawVal !== null) {
            rowEl.title = isX
                ? 'Tap to copy · Double-tap to duplicate · Hold to paste'
                : 'Tap to copy · Double-tap to duplicate to X register';
            let lastTapAt = 0;
            rowEl.addEventListener('click', () => {
                const now = Date.now();
                if (now - lastTapAt < 340) {
                    lastTapAt = 0;
                    triggerHaptic(true);
                    engine.pushValue(rawVal);
                    showStatus(`Pulled ${displayText} to X register`);
                    updateUI();
                    return;
                }
                lastTapAt = now;
                triggerHaptic();
                copyToClipboard(displayText);
                showStatus(`Copied ${label} (${displayText})`);
            });
        }

        return rowEl;
    }

    function renderStackDisplay() {
        if (!stackBox) return;
        stackBox.innerHTML = '';
        if (engine.stackMode === 'XYZT') {
            engine.ensureXYZT();
        }
        const count = engine.stack.count;

        if (isMobilePortrait()) {
            syncMobileStackRowHeight();
            const entryText = inputDisplay.value;
            const hasEntry = entryText.length > 0;

            if (engine.stackMode === 'XYZT') {
                if (hasEntry) {
                    // Preview lift (or overwrite when stackLiftDisabled) across T:, Z:, Y:, X:
                    const upper = engine.stackLiftDisabled
                        ? [engine.stack.get(0), engine.stack.get(1), engine.stack.get(2)]
                        : [engine.stack.get(1), engine.stack.get(2), engine.stack.get(3)];
                    for (let i = 0; i < 3; i++) {
                        const posFromTop = 4 - i;
                        const rawVal = upper[i];
                        stackBox.appendChild(createStackRowElement({
                            label: getRegisterLabel(posFromTop, true),
                            displayText: engine.formatNumber(rawVal),
                            rawVal,
                            isX: false
                        }));
                    }
                    stackBox.appendChild(createStackRowElement({
                        label: getRegisterLabel(1, true),
                        displayText: entryText.toUpperCase(),
                        isX: true,
                        isEditing: true
                    }));
                } else {
                    for (let i = 0; i < 4; i++) {
                        const posFromTop = 4 - i;
                        const rawVal = engine.stack.get(i);
                        stackBox.appendChild(createStackRowElement({
                            label: getRegisterLabel(posFromTop, true),
                            displayText: engine.formatNumber(rawVal),
                            rawVal,
                            isX: posFromTop === 1
                        }));
                    }
                }
            } else {
                const logicalCount = count + (hasEntry ? 1 : 0);

                if (logicalCount === 0) {
                    for (let pos = 4; pos >= 1; pos--) {
                        stackBox.appendChild(createStackRowElement({
                            label: getRegisterLabel(pos, true),
                            displayText: pos === 1 ? '0' : '',
                            isX: pos === 1,
                            isPlaceholder: true
                        }));
                    }
                } else {
                    // Pad empty upper rows (4:, Z:, Y:) so X: stays pinned to bottom of 4-line LCD
                    for (let pos = 4; pos > logicalCount; pos--) {
                        stackBox.appendChild(createStackRowElement({
                            label: getRegisterLabel(pos, true),
                            displayText: '',
                            isPlaceholder: true
                        }));
                    }

                    // Render existing stack items (lifted by +1 position if currently typing entry)
                    for (let i = 0; i < count; i++) {
                        const posFromTop = logicalCount - i;
                        const rawVal = engine.stack.get(i);
                        const formattedVal = engine.formatNumber(rawVal);
                        stackBox.appendChild(createStackRowElement({
                            label: getRegisterLabel(posFromTop, true),
                            displayText: formattedVal,
                            rawVal,
                            isX: posFromTop === 1
                        }));
                    }

                    // Render active inline entry buffer at X:
                    if (hasEntry) {
                        stackBox.appendChild(createStackRowElement({
                            label: getRegisterLabel(1, true),
                            displayText: entryText.toUpperCase(),
                            isX: true,
                            isEditing: true
                        }));
                    }
                }
            }
        } else if (count === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'stack-empty-onboarding';
            emptyEl.innerHTML = `
                <div class="empty-onboarding-header">
                    <span>RPN STACK READY</span>
                    <span>X / Y / Z / T REGISTERS</span>
                </div>
                <div class="empty-onboarding-steps">
                    Enter operand <code>25</code> → press <code>Enter ↵</code> → enter <code>4</code> → press <code>×</code>
                </div>
                <div class="empty-onboarding-actions">
                    <button type="button" class="empty-chip-btn" id="emptyTryDemoBtn">⚡ Load Demo Stack</button>
                    <button type="button" class="empty-chip-btn" id="emptyOpenPaletteBtn">⌘K Constants &amp; Ops</button>
                </div>
            `;
            stackBox.appendChild(emptyEl);

            emptyEl.querySelector('#emptyTryDemoBtn')?.addEventListener('click', () => {
                triggerHaptic(true);
                loadDemoStack();
            });
            emptyEl.querySelector('#emptyOpenPaletteBtn')?.addEventListener('click', () => {
                triggerHaptic();
                openPaletteModal();
            });
        } else {
            for (let i = 0; i < count; i++) {
                const posFromTop = count - i;
                const rawVal = engine.stack.get(i);
                const formattedVal = engine.formatNumber(rawVal);
                stackBox.appendChild(createStackRowElement({
                    label: getRegisterLabel(posFromTop, false),
                    displayText: formattedVal,
                    rawVal,
                    isX: posFromTop === 1
                }));
            }
        }

        if (stackContainer) {
            stackContainer.scrollTop = stackContainer.scrollHeight;
        }
    }

    function updateLCDStrip() {
        const count = engine.stack.count;
        const hasMem = engine.isValidStackVal(engine.registers['0']);
        const dispShortMap = {
            Standard: '',
            Fixed: `FIX${engine.decimalPlaces}`,
            Scientific: `SCI${engine.decimalPlaces}`,
            Engineering: `ENG${engine.decimalPlaces}`,
            Grouped: 'GRP'
        };

        lcdShiftBadge?.classList.toggle('active', isShiftActive);
        lcdHypBadge?.classList.toggle('active', engine.isHyperbolic);
        lcdMemBadge?.classList.toggle('active', hasMem);
        if (lcdAngleBtn) lcdAngleBtn.textContent = engine.angleUnit;
        if (lcdBaseBtn) {
            lcdBaseBtn.textContent = engine.numberBase;
            lcdBaseBtn.classList.toggle('is-nondefault', engine.numberBase !== 'DEC');
        }
        if (lcdWordBtn) {
            const isProg = engine.numberBase !== 'DEC';
            lcdWordBtn.textContent = `${engine.isSignedInt ? 'S' : 'U'}${engine.wordSize}`;
            lcdWordBtn.classList.toggle('is-hidden', !isProg);
            lcdWordBtn.classList.toggle('is-nondefault', isProg);
        }
        if (lcdDispBtn) {
            const dispText = dispShortMap[engine.displayType] || '';
            lcdDispBtn.textContent = dispText;
            lcdDispBtn.classList.toggle('is-hidden', dispText === '');
            lcdDispBtn.classList.toggle('is-nondefault', dispText !== '');
        }
        if (lcdStackBtn) lcdStackBtn.textContent = engine.stackMode === 'XYZT' ? 'STACK: XYZT' : `STACK: ${count}`;
    }

    function updateUI() {
        persistState();

        // 1. Render Stack Box (Inline LCD on mobile portrait, classic stack on desktop/landscape)
        renderStackDisplay();

        // 2. Update Status Bar Telemetry & Mobile LCD Strip
        const count = engine.stack.count;
        if (telemetryLastX) {
            const lx = engine.stack.lastX !== null && engine.isValidStackVal(engine.stack.lastX)
                ? engine.formatNumber(engine.stack.lastX)
                : '—';
            telemetryLastX.textContent = `Last X: ${lx}`;
        }
        if (telemetryDepth) {
            telemetryDepth.textContent = engine.stackMode === 'XYZT' ? 'Stack: XYZT' : `Stack: ${count}`;
        }
        if (undoHeaderBtn) {
            undoHeaderBtn.style.opacity = engine.undoStack.length > 0 ? '1' : '0.45';
        }
        updateLCDStrip();

        // 3. Segmented Controls & Mobile Menu Chip State
        document.querySelectorAll('#baseSegmented .segment-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.base === engine.numberBase);
        });
        document.querySelectorAll('#angleSegmented .segment-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.angle === engine.angleUnit);
        });
        document.querySelectorAll('[data-mobile-base]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mobileBase === engine.numberBase);
        });
        document.querySelectorAll('[data-mobile-display]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mobileDisplay === engine.displayType);
        });
        document.querySelectorAll('[data-mobile-stack-mode]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mobileStackMode === engine.stackMode);
        });
        document.querySelectorAll('[data-mobile-theme]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mobileTheme === currentTheme);
        });

        // 4. Menu Checkmarks
        if (menuDisplayStandard) menuDisplayStandard.textContent = 'Standard' + (engine.displayType === 'Standard' ? ' ✓' : '');
        if (menuDisplayFixed) menuDisplayFixed.textContent = 'Fixed digits' + (engine.displayType === 'Fixed' ? ' ✓' : '');
        if (menuDisplayScientific) menuDisplayScientific.textContent = 'Scientific' + (engine.displayType === 'Scientific' ? ' ✓' : '');
        if (menuDisplayEngineering) menuDisplayEngineering.textContent = 'Engineering (ENG)' + (engine.displayType === 'Engineering' ? ' ✓' : '');
        if (menuDisplayGrouped) menuDisplayGrouped.textContent = 'Grouped (1,000)' + (engine.displayType === 'Grouped' ? ' ✓' : '');
        if (menuStackUnlimited) menuStackUnlimited.textContent = 'Stack: Unlimited (HP-48)' + (engine.stackMode === 'UNLIMITED' ? ' ✓' : '');
        if (menuStackXYZT) menuStackXYZT.textContent = 'Stack: Classic 4-Level (XYZT)' + (engine.stackMode === 'XYZT' ? ' ✓' : '');

        // 5. Update Keypad States
        updateKeypadState();
    }

    function updateKeypadState() {
        // Toggle mobile HEX row (A-F + bitwise)
        keypadMobile?.classList.toggle('hex-active', engine.numberBase === 'HEX');

        // Hex buttons A-F
        document.querySelectorAll('.btn-hex').forEach(btn => {
            btn.disabled = (engine.numberBase !== 'HEX');
        });

        // Numeric buttons depending on base
        document.querySelectorAll('.btn-num').forEach(btn => {
            if (btn.classList.contains('btn-hex')) return;
            if (btn.dataset.val === '.') {
                btn.disabled = false;
                return;
            }
            const digit = parseInt(btn.dataset.val, 10);
            if (isNaN(digit)) return;
            if (engine.numberBase === 'BIN') {
                btn.disabled = (digit > 1);
            } else if (engine.numberBase === 'OCT') {
                btn.disabled = (digit > 7);
            } else {
                btn.disabled = false;
            }
        });

        // Hyp button state on all keypads
        document.querySelectorAll('.hyp-toggle-btn').forEach(btn => {
            btn.classList.toggle('checked', engine.isHyperbolic);
        });

        // Trig button labels for Hyperbolic mode across all active keypads
        document.querySelectorAll('.trig-sin').forEach(btn => { btn.textContent = engine.isHyperbolic ? 'sinh' : 'sin'; });
        document.querySelectorAll('.trig-cos').forEach(btn => { btn.textContent = engine.isHyperbolic ? 'cosh' : 'cos'; });
        document.querySelectorAll('.trig-tan').forEach(btn => { btn.textContent = engine.isHyperbolic ? 'tanh' : 'tan'; });
        document.querySelectorAll('.trig-asin').forEach(btn => { btn.textContent = engine.isHyperbolic ? 'arsinh' : 'asin'; });
        document.querySelectorAll('.trig-acos').forEach(btn => { btn.textContent = engine.isHyperbolic ? 'arcosh' : 'acos'; });
        document.querySelectorAll('.trig-atan').forEach(btn => { btn.textContent = engine.isHyperbolic ? 'artanh' : 'atan'; });
        document.querySelectorAll('.trig-asin-label').forEach(el => {
            el.innerHTML = engine.isHyperbolic ? 'sinh<sup>−1</sup>' : 'sin<sup>−1</sup>';
        });
        document.querySelectorAll('.trig-acos-label').forEach(el => {
            el.innerHTML = engine.isHyperbolic ? 'cosh<sup>−1</sup>' : 'cos<sup>−1</sup>';
        });
        document.querySelectorAll('.trig-atan-label').forEach(el => {
            el.innerHTML = engine.isHyperbolic ? 'tanh<sup>−1</sup>' : 'tan<sup>−1</sup>';
        });
    }

    function showStatus(msg) {
        if (statusBarText) statusBarText.textContent = msg;
        if (lcdToast) lcdToast.textContent = msg;
        if (errorTimeout) clearTimeout(errorTimeout);
        errorTimeout = setTimeout(() => {
            if (statusBarText) statusBarText.textContent = '';
            if (lcdToast) lcdToast.textContent = '';
        }, 4000);
    }

    function loadDemoStack() {
        engine.saveSnapshot();
        engine.stack.clear();
        engine.stack.push(1024);
        engine.stack.push(256);
        engine.stack.push(3.14159265358979);
        engine.stack.push(42);
        engine.logOperation('DEMO_LOAD', [], 42);
        updateUI();
        showStatus('Loaded sample RPN registers (T, Z, Y, X)');
    }

    function processInputOrCommand(rawText) {
        triggerHaptic(true);
        const text = (rawText || '').trim();

        if (text === '') {
            const res = engine.executeOperation('ENTER');
            if (!res.success && engine.stack.count === 0) {
                showStatus('Stack is empty — type a number first');
            }
            updateUI();
            return;
        }

        // Explicit command escape prefix (e.g. /swap, /add in HEX mode)
        if (text.startsWith('/')) {
            const cmdText = text.slice(1).trim();
            inputDisplay.value = '';
            const res = engine.executeOperation(cmdText);
            if (!res.success) showStatus(res.error || 'Operation failed');
            updateUI();
            return;
        }

        // In non-DEC bases (HEX/BIN/OCT), prioritize valid radix literals (so 0xE and 0xADD are numbers!)
        if (engine.numberBase !== 'DEC') {
            const parsedRadix = engine.parseInput(text);
            if (!Number.isNaN(parsedRadix)) {
                inputDisplay.value = '';
                if (engine.stackMode === 'XYZT') {
                    const res = engine.executeOperation('ENTER', parsedRadix);
                    if (!res.success) showStatus(res.error || 'Operation failed');
                } else {
                    engine.pushValue(parsedRadix);
                    engine.logOperation('PUSH', [], parsedRadix);
                }
                updateUI();
                return;
            }
            if (engine.isCommand(text)) {
                inputDisplay.value = '';
                const res = engine.executeOperation(text);
                if (!res.success) showStatus(res.error || 'Operation failed');
                updateUI();
                return;
            }
            showStatus('Invalid radix literal (prefix / for commands)');
            return;
        }

        // DEC mode: recognize command or constant first
        if (engine.isCommand(text)) {
            inputDisplay.value = '';
            const res = engine.executeOperation(text);
            if (!res.success) {
                showStatus(res.error || 'Operation failed');
            }
            updateUI();
            return;
        }

        // Otherwise parse numeric value
        const parsed = engine.parseInput(text);
        if (!Number.isNaN(parsed)) {
            inputDisplay.value = '';
            if (engine.stackMode === 'XYZT') {
                const res = engine.executeOperation('ENTER', parsed);
                if (!res.success) showStatus(res.error || 'Operation failed');
            } else {
                engine.pushValue(parsed);
                engine.logOperation('PUSH', [], parsed);
            }
            updateUI();
        } else {
            showStatus('Unrecognized number or command (Press ⌘K for list)');
        }
    }

    function toggleEntrySign() {
        let val = inputDisplay.value;
        if (!val) return;
        const eIdx = val.toUpperCase().indexOf('E');
        if (eIdx !== -1 && engine.numberBase === 'DEC') {
            const mantissa = val.slice(0, eIdx + 1);
            const exp = val.slice(eIdx + 1);
            if (exp.startsWith('-')) {
                inputDisplay.value = mantissa + exp.slice(1);
            } else if (exp.startsWith('+')) {
                inputDisplay.value = mantissa + '-' + exp.slice(1);
            } else {
                inputDisplay.value = mantissa + '-' + exp;
            }
        } else {
            if (val.startsWith('-')) {
                inputDisplay.value = val.slice(1);
            } else {
                inputDisplay.value = '-' + val;
            }
        }
    }

    function handleOperation(op) {
        triggerHaptic(op === 'ENTER' || op === 'CLA');

        // Undo/Redo reverse stack actions without touching any entry in progress
        if (op === 'UNDO' || op === 'REDO') {
            const res = engine.executeOperation(op);
            if (!res.success) {
                showStatus(res.error || 'Operation failed');
            } else {
                showStatus(op === 'UNDO' ? 'Undid last action' : 'Redid action');
            }
            updateUI();
            return;
        }

        const currentText = inputDisplay.value.trim();

        // Hardware RPN convention: ± (CHS) edits entry in-place when typing
        if (op === 'NEG' && currentText !== '' && !currentText.startsWith('/')) {
            const isCmdInDec = engine.numberBase === 'DEC' && engine.isCommand(currentText);
            if (!isCmdInDec) {
                toggleEntrySign();
                renderStackDisplay();
                return;
            }
        }

        // Hardware RPN convention: Backspace deletes digit when typing, or drops/clears X when empty
        if (op === 'BACKSPACE') {
            if (currentText !== '') {
                inputDisplay.value = inputDisplay.value.slice(0, -1);
                renderStackDisplay();
                return;
            }
            op = engine.stackMode === 'XYZT' ? 'CLR' : 'DROP';
        }

        let inputVal = null;

        if (currentText !== '') {
            if (currentText.startsWith('/')) {
                engine.executeOperation(currentText.slice(1).trim());
                inputDisplay.value = '';
            } else if (engine.numberBase !== 'DEC') {
                const parsedRadix = engine.parseInput(currentText);
                if (!Number.isNaN(parsedRadix)) {
                    inputVal = parsedRadix;
                    inputDisplay.value = '';
                } else if (engine.isCommand(currentText)) {
                    engine.executeOperation(currentText);
                    inputDisplay.value = '';
                } else {
                    showStatus('Invalid entry buffer');
                    return;
                }
            } else if (engine.isCommand(currentText)) {
                engine.executeOperation(currentText);
                inputDisplay.value = '';
            } else {
                const parsed = engine.parseInput(currentText);
                if (!Number.isNaN(parsed)) {
                    inputVal = parsed;
                    inputDisplay.value = '';
                } else {
                    showStatus('Invalid entry buffer');
                    return;
                }
            }
        }

        const res = engine.executeOperation(op, inputVal);
        if (!res.success) {
            if (inputVal !== null) {
                inputDisplay.value = currentText;
            }
            showStatus(res.error || 'Operation failed');
        } else if (op === 'M_STORE') {
            showStatus(`Stored ${engine.formatNumber(res.result)} → M`);
        } else if (op === 'M_ADD' || op === 'M_SUB') {
            showStatus(`M = ${engine.formatNumber(res.result)}`);
        } else if (op === 'M_CLEAR') {
            showStatus('Memory cleared');
        } else if (op === 'TO_FRAC' && res.fraction) {
            const f = res.fraction;
            const label = f.mixed !== f.improper ? `${f.mixed} (${f.improper})` : f.improper;
            showStatus(`${engine.formatNumber(res.result)} ${f.exact ? '=' : '≈'} ${label}`);
        } else if (op === 'TO_DMS' && res.formattedDMS) {
            showStatus(`${res.formattedDMS} (D.MMSS = ${engine.formatNumber(res.result)})`);
        } else if (op === 'FROM_DMS' && res.formattedDMS) {
            showStatus(`${res.formattedDMS} → ${engine.formatNumber(res.result)}°`);
        } else if (op === 'DRG_CONV' && res.angleUnit) {
            showStatus(`Converted ${res.prevAngleUnit} → ${res.angleUnit}: ${engine.formatNumber(res.result)}`);
        }
        updateUI();
    }

    function appendDigit(digit) {
        triggerHaptic();
        if (digit === 'EXP') {
            if (engine.numberBase === 'HEX') {
                inputDisplay.value += 'E';
            } else if (!inputDisplay.value.toUpperCase().includes('E')) {
                inputDisplay.value += (inputDisplay.value === '' ? '1E' : 'E');
            }
        } else if (digit === '.') {
            if (engine.numberBase === 'DEC' && inputDisplay.value.toUpperCase().includes('E')) {
                return;
            }
            if (!inputDisplay.value.includes('.')) {
                inputDisplay.value += (inputDisplay.value === '' || inputDisplay.value === '-') ? '0.' : '.';
            }
        } else {
            inputDisplay.value += digit.toUpperCase();
        }
        renderStackDisplay();
        if (!isMobileViewport()) {
            inputDisplay.focus();
        }
    }

    function setupResizeGrip() {
        const card = document.querySelector('.calculator-card');
        const grip = document.querySelector('.resize-grip');
        if (!card || !grip) return;

        let isDragging = false;
        let startY = 0;
        let startHeight = 0;

        const savedH = localStorage.getItem('rpn_card_height');
        if (savedH && window.innerWidth >= 600) {
            const parsed = parseInt(savedH, 10);
            if (!isNaN(parsed) && parsed >= 560) {
                const maxH = Math.floor(window.innerHeight * 0.96);
                card.style.height = `${Math.min(maxH, parsed)}px`;
            } else {
                card.style.height = '590px';
            }
        } else if (window.innerWidth >= 600) {
            card.style.height = '590px';
        }

        function onPointerDown(e) {
            if (window.innerWidth < 600) return;
            isDragging = true;
            startY = e.clientY || (e.touches && e.touches[0].clientY);
            startHeight = card.offsetHeight;
            document.body.style.cursor = 'ns-resize';
            document.body.style.userSelect = 'none';
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp);
            window.addEventListener('touchmove', onPointerMove);
            window.addEventListener('touchend', onPointerUp);
        }

        function onPointerMove(e) {
            if (!isDragging) return;
            const clientY = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0].clientY);
            if (clientY === undefined) return;
            const delta = clientY - startY;
            const maxH = Math.floor(window.innerHeight * 0.96);
            const newH = Math.max(560, Math.min(maxH, startHeight + delta));
            card.style.height = `${newH}px`;
            if (stackContainer) {
                stackContainer.scrollTop = stackContainer.scrollHeight;
            }
        }

        function onPointerUp() {
            if (isDragging) {
                isDragging = false;
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('touchmove', onPointerMove);
                window.removeEventListener('touchend', onPointerUp);
                localStorage.setItem('rpn_card_height', card.offsetHeight.toString());
            }
        }

        grip.addEventListener('pointerdown', onPointerDown);
        grip.addEventListener('touchstart', onPointerDown, { passive: true });
    }

    /**
     * Command, Unit Conversions & Constants Palette (⌘K)
     */
    const paletteCatalog = [
        // Pro Tool Launchers
        { cmd: 'OPEN_UNITS', symbol: '⇄', title: 'Open Engineering Unit Converter', meta: 'Shortcut: ⌥U', keywords: 'unit convert converter length pressure temp dbm psi' },
        { cmd: 'OPEN_TVM', symbol: 'TVM', title: 'Open Financial TVM Solver (HP-12C)', meta: 'Shortcut: ⌥F', keywords: 'tvm finance mortgage loan interest pmt fv pv n iyr' },
        { cmd: 'OPEN_REGISTERS', symbol: 'R0-9', title: 'Open Memory Registers Drawer (R0–R9)', meta: 'STO / RCL', keywords: 'register memory sto rcl drawer' },
        { cmd: 'OPEN_BITS', symbol: '0101', title: 'Open 8/16/32/64-Bit Inspector', meta: 'Programmer', keywords: 'bit binary hex word size signed unsigned twos complement' },
        { cmd: 'SHARE_LINK', symbol: '🔗', title: 'Copy Shareable Stack & Tape Link', meta: 'URL Hash', keywords: 'share link url export tape stack' },
        { cmd: 'PD_AI', symbol: '✨', title: 'AI Formula → Step-by-Step RPN Solver', meta: 'Early Access', keywords: 'ai formula word problem steps solver explain' },
        { cmd: 'PD_IRR', symbol: 'IRR', title: 'Cash-Flow IRR/NPV & Loan Amortization', meta: 'Early Access', keywords: 'irr npv cash flow amortization schedule bond ytm' },
        { cmd: 'PD_COMPLEX', symbol: 'a+bi', title: 'Complex Phasors & Parallel Impedance Z1||Z2', meta: 'Early Access', keywords: 'complex imaginary phasor impedance z1 z2 parallel rf' },
        { cmd: 'PD_MACROS', symbol: 'PRGM', title: 'Programmable RPN Macros & PDF Audit Export', meta: 'Early Access', keywords: 'macro prgm program pdf audit sheet export' },
        { cmd: 'PD_DESKTOP', symbol: '⌥SPC', title: 'macOS / Windows Menu-Bar Hotkey Desktop App', meta: 'Early Access', keywords: 'desktop mac windows hotkey menu bar tray app' },

        // CODATA Physical Constants
        ...engine.constantsCatalog.map(c => ({
            cmd: c.cmd,
            symbol: c.symbol,
            title: c.name,
            meta: `${c.value} ${c.unit}`.trim(),
            keywords: `${c.name} ${c.alias} ${c.symbol} constant`.toLowerCase()
        })),

        // Math, Polar, Percent & Bitwise
        { cmd: 'SUM', symbol: 'Σ', title: 'Sum All Stack Items', meta: 'Command: sum', keywords: 'sum total aggregate add all' },
        { cmd: 'MEAN', symbol: 'x̄', title: 'Arithmetic Mean (Average) of Stack', meta: 'Command: mean', keywords: 'mean average stat' },
        { cmd: 'CUBE', symbol: 'x³', title: 'Cube (x³)', meta: 'Command: cube', keywords: 'cube power x3' },
        { cmd: 'CBRT', symbol: '³√x', title: 'Cube Root', meta: 'Command: cbrt', keywords: 'cbrt cube root' },
        { cmd: 'XROOT', symbol: 'ˣ√y', title: 'x-th Root of y', meta: 'Command: xroot', keywords: 'xroot root y' },
        { cmd: 'NCR', symbol: 'nCr', title: 'Combinations (n choose r)', meta: 'Command: ncr', keywords: 'ncr combinations choose' },
        { cmd: 'NPR', symbol: 'nPr', title: 'Permutations (n permute r)', meta: 'Command: npr', keywords: 'npr permutations' },
        { cmd: 'PCT', symbol: '%', title: 'Percent of Y (y × x / 100)', meta: 'Op: PCT', keywords: 'percent pct percentage' },
        { cmd: 'PCT_CHG', symbol: 'Δ%', title: 'Percent Change from Y to X', meta: 'Op: PCT_CHG', keywords: 'percent change delta' },
        { cmd: 'TO_POLAR', symbol: '→P', title: 'Rectangular → Polar (x, y → r, θ)', meta: 'Op: TO_POLAR', keywords: 'polar rect vector angle' },
        { cmd: 'TO_RECT', symbol: '→R', title: 'Polar → Rectangular (r, θ → x, y)', meta: 'Op: TO_RECT', keywords: 'rectangular polar vector' },
        { cmd: 'AND', symbol: '&', title: 'Bitwise AND (y AND x)', meta: 'Programmer', keywords: 'bitwise and mask' },
        { cmd: 'OR', symbol: '|', title: 'Bitwise OR (y OR x)', meta: 'Programmer', keywords: 'bitwise or' },
        { cmd: 'XOR', symbol: '^', title: 'Bitwise XOR (y XOR x)', meta: 'Programmer', keywords: 'bitwise xor' },
        { cmd: 'NOT', symbol: '~', title: 'Bitwise NOT (Word-size aware)', meta: 'Programmer', keywords: 'bitwise not invert' },
        { cmd: 'SHL', symbol: '≪', title: 'Bit Shift Left by 1', meta: 'Programmer', keywords: 'shift left shl' },
        { cmd: 'SHR', symbol: '≫', title: 'Bit Shift Right by 1', meta: 'Programmer', keywords: 'shift right shr' },
        { cmd: 'LSR', symbol: '≫u', title: 'Logical Shift Right (Unsigned)', meta: 'Programmer', keywords: 'lsr logical shift right unsigned' },
        { cmd: 'ASR', symbol: '≫s', title: 'Arithmetic Shift Right (Signed)', meta: 'Programmer', keywords: 'asr arithmetic shift right signed' },
        { cmd: 'ROL', symbol: '↺', title: 'Rotate Left by 1 Bit', meta: 'Programmer', keywords: 'rol rotate left circular' },
        { cmd: 'ROR', symbol: '↻', title: 'Rotate Right by 1 Bit', meta: 'Programmer', keywords: 'ror rotate right circular' },
        { cmd: 'NAND', symbol: '!&', title: 'Bitwise NAND ~(y AND x)', meta: 'Programmer', keywords: 'bitwise nand gate' },
        { cmd: 'NOR', symbol: '!|', title: 'Bitwise NOR ~(y OR x)', meta: 'Programmer', keywords: 'bitwise nor gate' },
        { cmd: 'XNOR', symbol: '!^', title: 'Bitwise XNOR ~(y XOR x)', meta: 'Programmer', keywords: 'bitwise xnor nxor equivalence' },
        { cmd: 'BSWAP', symbol: '⇄B', title: 'Byte Swap (Endianness)', meta: 'Programmer', keywords: 'bswap byte swap endian reverse' },
        { cmd: 'MOD', symbol: 'mod', title: 'Floored Modulo (HP-48)', meta: 'Command: mod', keywords: 'modulo floored mod' },
        { cmd: 'RMD', symbol: 'rmd', title: 'Truncated Remainder (C / JS)', meta: 'Command: rmd', keywords: 'remainder rmd rem truncated' },
        { cmd: 'DRG_CONV', symbol: 'DRG>', title: 'Convert Angle Unit (DEG→RAD→GRAD)', meta: 'Command: drg>', keywords: 'drg angle convert degrees radians gradians' },
        { cmd: 'TO_FRAC', symbol: '→FRAC', title: 'Approximate X as Fraction (a/b)', meta: 'Command: ->frac', keywords: 'fraction rational ratio approx' },
        { cmd: 'TO_DMS', symbol: '→DMS', title: 'Decimal Degrees → D.MMSS (HMS)', meta: 'Command: ->dms', keywords: 'dms hms degrees minutes seconds' },
        { cmd: 'FROM_DMS', symbol: 'DMS→', title: 'D.MMSS (HMS) → Decimal Degrees', meta: 'Command: dms->', keywords: 'dms hms decimal degrees convert' },
        { cmd: 'GCD', symbol: 'GCD', title: 'Greatest Common Divisor', meta: 'Command: gcd', keywords: 'gcd hcf divisor factor' },
        { cmd: 'LCM', symbol: 'LCM', title: 'Least Common Multiple', meta: 'Command: lcm', keywords: 'lcm multiple' },
        { cmd: 'STD_S', symbol: 's', title: 'Sample Standard Deviation (n−1)', meta: 'Command: std_s', keywords: 'std sdev sample deviation statistics' },
        { cmd: 'STD_P', symbol: 'σ', title: 'Population Standard Deviation (n)', meta: 'Command: std_p', keywords: 'std sigma population deviation statistics' },
        { cmd: 'ABS', symbol: '|x|', title: 'Absolute Value', meta: 'Command: abs', keywords: 'abs absolute magnitude' },
        { cmd: 'UNDO', symbol: '↶', title: 'Undo Last Operation', meta: 'Shortcut: ⌘Z', keywords: 'undo revert back' },
        { cmd: 'REDO', symbol: '↷', title: 'Redo Operation', meta: 'Shortcut: ⌘Y', keywords: 'redo forward' },
        { cmd: 'SWAP', symbol: 'x↔y', title: 'Swap X and Y Registers', meta: 'Command: swap', keywords: 'swap exchange xy' },
        { cmd: 'LASTX', symbol: 'LstX', title: 'Recall Last X Operand', meta: 'Command: lastx', keywords: 'lastx recall previous' },

        // Engineering Unit Conversions
        ...engine.unitConversions.map(u => ({
            cmd: `CONV_${u.id}`,
            symbol: `${u.from}→${u.to}`,
            title: u.label,
            meta: u.category,
            keywords: `${u.label} ${u.from} ${u.to} ${u.category} convert unit`.toLowerCase()
        }))
    ];

    function runPaletteCommand(cmd) {
        closeModal();
        if (cmd === 'OPEN_UNITS') { openUnitModal(); return; }
        if (cmd === 'OPEN_TVM') { openTvmModal(); return; }
        if (cmd === 'OPEN_REGISTERS') { openRegistersModal(); return; }
        if (cmd === 'OPEN_BITS') { openBitModal(); return; }
        if (cmd === 'SHARE_LINK') { shareCalculationLink(); return; }
        if (cmd === 'PD_AI') { window.RPNSmokeTest?.openPaintedDoor('ai_step_solver', 'command_palette'); return; }
        if (cmd === 'PD_IRR') { window.RPNSmokeTest?.openPaintedDoor('irr_npv_amort', 'command_palette'); return; }
        if (cmd === 'PD_COMPLEX') { window.RPNSmokeTest?.openPaintedDoor('complex_ee_rf', 'command_palette'); return; }
        if (cmd === 'PD_MACROS') { window.RPNSmokeTest?.openPaintedDoor('macros_pdf_audit', 'command_palette'); return; }
        if (cmd === 'PD_DESKTOP') { window.RPNSmokeTest?.openPaintedDoor('desktop_hud_app', 'command_palette'); return; }
        if (cmd.startsWith('CONV_')) {
            if (!ProManager.consumeUse('units')) return;
            recordRecentConversion(cmd.slice(5));
        }
        handleOperation(cmd);
    }

    function renderPaletteList(query = '') {
        if (!paletteList) return;
        paletteList.innerHTML = '';
        const q = query.trim().toLowerCase();
        const filtered = q === ''
            ? paletteCatalog
            : paletteCatalog.filter(item =>
                item.keywords.includes(q) ||
                item.title.toLowerCase().includes(q) ||
                item.symbol.toLowerCase().includes(q)
            );

        if (filtered.length === 0) {
            paletteList.innerHTML = '<div style="padding: 18px; text-align:center; color: var(--text-muted); font-size: 12.5px;">No matching constants, units, or commands found.</div>';
            return;
        }

        filtered.forEach((item, idx) => {
            const el = document.createElement('div');
            el.className = 'palette-item' + (idx === 0 ? ' selected' : '');
            el.dataset.cmd = item.cmd;
            el.innerHTML = `
                <div class="palette-item-left">
                    <span class="palette-symbol">${item.symbol}</span>
                    <span class="palette-title">${item.title}</span>
                </div>
                <span class="palette-meta">${item.meta}</span>
            `;
            el.addEventListener('click', () => runPaletteCommand(item.cmd));
            paletteList.appendChild(el);
        });
    }

    function openPaletteModal() {
        renderPaletteList('');
        openModal(paletteModal);
        if (paletteSearchInput) {
            paletteSearchInput.value = '';
            paletteSearchInput.focus();
            setTimeout(() => paletteSearchInput.focus(), 40);
        }
    }

    paletteSearchInput?.addEventListener('input', () => {
        renderPaletteList(paletteSearchInput.value);
    });

    paletteSearchInput?.addEventListener('keydown', (e) => {
        const items = Array.from(paletteList?.querySelectorAll('.palette-item') || []);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (items.length === 0) return;
            e.preventDefault();
            let curIdx = items.findIndex(el => el.classList.contains('selected'));
            if (curIdx === -1) curIdx = 0;
            items[curIdx].classList.remove('selected');
            const nextIdx = e.key === 'ArrowDown'
                ? (curIdx + 1) % items.length
                : (curIdx - 1 + items.length) % items.length;
            items[nextIdx].classList.add('selected');
            items[nextIdx].scrollIntoView({ block: 'nearest' });
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            const firstSelected = paletteList?.querySelector('.palette-item.selected') || paletteList?.querySelector('.palette-item');
            if (firstSelected && firstSelected.dataset.cmd) {
                runPaletteCommand(firstSelected.dataset.cmd);
            }
        }
    });

    function cycleAngleUnit() {
        const units = ['DEG', 'RAD', 'GRAD'];
        const next = units[(units.indexOf(engine.angleUnit) + 1) % units.length];
        setAngleUnit(next);
        showStatus(`Angle: ${next}`);
    }

    function cycleNumberBase() {
        const bases = ['DEC', 'HEX', 'BIN', 'OCT'];
        const next = bases[(bases.indexOf(engine.numberBase) + 1) % bases.length];
        setNumberBase(next);
        showStatus(`Base: ${next}`);
    }

    function cycleDisplayFormat() {
        const formats = ['Standard', 'Fixed', 'Scientific', 'Engineering', 'Grouped'];
        const next = formats[(formats.indexOf(engine.displayType) + 1) % formats.length];
        engine.displayType = next;
        updateUI();
        showStatus(`Format: ${next}`);
    }

    function setupEventListeners() {
        // Segmented Control Clicks (Base & Angle)
        document.querySelectorAll('#baseSegmented .segment-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                triggerHaptic();
                setNumberBase(btn.dataset.base);
            });
        });

        document.querySelectorAll('#angleSegmented .segment-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                triggerHaptic();
                setAngleUnit(btn.dataset.angle);
            });
        });

        // LCD Status Strip Pill Clicks
        lcdAngleBtn?.addEventListener('click', () => {
            triggerHaptic();
            cycleAngleUnit();
        });
        lcdBaseBtn?.addEventListener('click', () => {
            triggerHaptic();
            cycleNumberBase();
        });
        lcdDispBtn?.addEventListener('click', () => {
            triggerHaptic();
            cycleDisplayFormat();
        });
        lcdStackBtn?.addEventListener('click', () => {
            triggerHaptic();
            renderLogTable();
            openModal(logModal);
        });
        lcdWordBtn?.addEventListener('click', () => {
            triggerHaptic();
            openBitModal();
        });

        // Mobile LCD Swipe-Left to Backspace / Drop X
        if (stackContainer) {
            let touchStartX = 0;
            let touchStartY = 0;
            stackContainer.addEventListener('touchstart', (e) => {
                if (e.touches.length === 1) {
                    touchStartX = e.touches[0].clientX;
                    touchStartY = e.touches[0].clientY;
                }
            }, { passive: true });
            stackContainer.addEventListener('touchend', (e) => {
                if (e.changedTouches.length === 1) {
                    const dx = e.changedTouches[0].clientX - touchStartX;
                    const dy = e.changedTouches[0].clientY - touchStartY;
                    if (dx < -48 && Math.abs(dy) < 32 && isMobilePortrait()) {
                        handleOperation('BACKSPACE');
                    }
                }
            }, { passive: true });
        }

        // Mobile Quick Menu Sheet Controls
        document.querySelectorAll('[data-mobile-theme]').forEach(btn => {
            btn.addEventListener('click', () => {
                triggerHaptic();
                setTheme(btn.dataset.mobileTheme);
                updateUI();
            });
        });
        document.querySelectorAll('[data-mobile-base]').forEach(btn => {
            btn.addEventListener('click', () => {
                triggerHaptic();
                setNumberBase(btn.dataset.mobileBase);
            });
        });
        document.querySelectorAll('[data-mobile-display]').forEach(btn => {
            btn.addEventListener('click', () => {
                triggerHaptic();
                engine.displayType = btn.dataset.mobileDisplay;
                updateUI();
            });
        });
        document.querySelectorAll('[data-mobile-stack-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                triggerHaptic();
                const mode = btn.dataset.mobileStackMode;
                if (mode === 'UNLIMITED' || mode === 'XYZT') {
                    engine.setStackMode(mode);
                    inputDisplay.value = '';
                    updateUI();
                    showStatus(mode === 'XYZT' ? 'Stack Mode: Classic 4-Level (XYZT)' : 'Stack Mode: Unlimited (HP-48)');
                }
            });
        });
        document.querySelectorAll('[data-mobile-action]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.mobileAction;
                triggerHaptic();
                if (act === 'toggle-sound') {
                    toggleSound();
                    return;
                }
                if (act === 'clear-memory') {
                    closeModal();
                    handleOperation('M_CLEAR');
                    return;
                }
                closeModal();
                handleMenuAction(act);
            });
        });

        // Status Bar Telemetry Clicks
        telemetryLastX?.addEventListener('click', () => {
            handleOperation('LASTX');
        });
        telemetryDepth?.addEventListener('click', () => {
            renderLogTable();
            openModal(logModal);
        });

        // Touch-friendly Dropdown Toggle for Landscape Phone / Tablet Menus
        document.querySelectorAll('.desktop-menu .dropdown > span').forEach(label => {
            label.addEventListener('click', (e) => {
                e.stopPropagation();
                const parent = label.parentElement;
                const willOpen = !parent.classList.contains('open');
                document.querySelectorAll('.desktop-menu .dropdown.open').forEach(d => d.classList.remove('open'));
                if (willOpen) parent.classList.add('open');
            });
        });
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.desktop-menu .dropdown') || e.target.closest('.dropdown-menu button')) {
                document.querySelectorAll('.desktop-menu .dropdown.open').forEach(d => d.classList.remove('open'));
            }
        });

        function executeMobileShiftForButton(btn) {
            const shiftOp = btn.dataset.shiftOp;
            const shiftAction = btn.dataset.shiftAction;
            setShiftActive(false);

            if (shiftAction === 'cycle-base') {
                triggerHaptic(true);
                cycleNumberBase();
                return true;
            }
            if (shiftAction === 'show-decimal') {
                triggerHaptic(true);
                decimalInput.value = engine.decimalPlaces;
                openModal(decimalModal);
                return true;
            }
            if (shiftAction === 'cla') {
                triggerHaptic(true);
                inputDisplay.value = '';
                engine.executeOperation('CLA');
                showStatus('Cleared stack (Undo to restore)');
                updateUI();
                return true;
            }
            if (shiftAction === 'show-log') {
                triggerHaptic(true);
                renderLogTable();
                openModal(logModal);
                return true;
            }
            if (shiftAction === 'palette') {
                triggerHaptic(true);
                openPaletteModal();
                return true;
            }
            if (shiftOp) {
                handleOperation(shiftOp);
                return true;
            }
            return false;
        }

        // Keypad Section Long-Press-to-Shift (350ms) & Button Clicks
        const keypadSectionEl = document.querySelector('.keypad-section');
        const LONG_PRESS_MS = 350;
        const MOVE_TOLERANCE_PX = 12;
        let longPressTimer = null;
        let longPressCell = null;
        let longPressStart = { x: 0, y: 0 };
        let longPressFired = false;

        function clearLongPress() {
            if (longPressTimer) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
            }
            if (longPressCell) {
                longPressCell.classList.remove('is-holding');
                longPressCell = null;
            }
        }

        keypadSectionEl.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });

        keypadSectionEl.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            unlockAudioContext();
            longPressFired = false;
            clearLongPress();

            const btn = e.target.closest('button') || (isShiftActive ? e.target.closest('.mkey-cell')?.querySelector('button') : null);
            if (!btn || btn.disabled) return;
            if (!btn.closest('#keypadMobile')) return;
            if (!btn.dataset.shiftOp && !btn.dataset.shiftAction) return;

            longPressStart = { x: e.clientX, y: e.clientY };
            longPressCell = btn.closest('.mkey-cell');
            if (longPressCell) longPressCell.classList.add('is-holding');

            longPressTimer = setTimeout(() => {
                longPressTimer = null;
                if (longPressCell) {
                    longPressCell.classList.remove('is-holding');
                    longPressCell = null;
                }
                longPressFired = true;
                suppressNextClick = true;
                suppressClickUntil = Date.now() + 2000;
                executeMobileShiftForButton(btn);
            }, LONG_PRESS_MS);
        });

        keypadSectionEl.addEventListener('pointermove', (e) => {
            if (!longPressTimer) return;
            const dist = Math.hypot(e.clientX - longPressStart.x, e.clientY - longPressStart.y);
            if (dist > MOVE_TOLERANCE_PX) {
                clearLongPress();
            }
        });

        const endLongPress = () => {
            clearLongPress();
            if (longPressFired) {
                longPressFired = false;
                suppressNextClick = true;
                suppressClickUntil = Date.now() + 400;
            }
        };
        keypadSectionEl.addEventListener('pointerup', endLongPress);
        keypadSectionEl.addEventListener('pointercancel', endLongPress);

        keypadSectionEl.addEventListener('click', (e) => {
            const btn = e.target.closest('button') || (isShiftActive ? e.target.closest('.mkey-cell')?.querySelector('button') : null);
            if (!btn || btn.disabled) return;

            if (btn.dataset.action === 'mobile-menu') {
                triggerHaptic();
                setShiftActive(false);
                openModal(mobileMenuModal);
                return;
            }

            if (btn.dataset.action === 'shift') {
                triggerHaptic();
                setShiftActive(!isShiftActive);
                return;
            }

            const isMobileKey = Boolean(btn.closest('#keypadMobile'));
            if (isMobileKey && isShiftActive) {
                if (executeMobileShiftForButton(btn)) return;
            }

            if (isMobileKey && isShiftActive) {
                setShiftActive(false);
            }

            if (btn.dataset.val !== undefined) {
                appendDigit(btn.dataset.val);
            } else if (btn.dataset.action === 'enter') {
                processInputOrCommand(inputDisplay.value);
            } else if (btn.dataset.action === 'palette') {
                triggerHaptic();
                openPaletteModal();
                return;
            } else if (btn.dataset.action === 'clr') {
                triggerHaptic();
                if (inputDisplay.value !== '') {
                    inputDisplay.value = '';
                    renderStackDisplay();
                } else if (engine.stackMode === 'XYZT') {
                    engine.executeOperation('CLR');
                    updateUI();
                } else {
                    engine.dropTop();
                    updateUI();
                }
            } else if (btn.dataset.action === 'cla') {
                triggerHaptic(true);
                inputDisplay.value = '';
                engine.executeOperation('CLA');
                showStatus('Cleared stack (Press ⌘Z or Undo to restore)');
                updateUI();
            } else if (btn.dataset.action === 'hyp') {
                triggerHaptic();
                engine.isHyperbolic = !engine.isHyperbolic;
                updateUI();
            } else if (btn.dataset.action === 'cycle-angle') {
                triggerHaptic();
                cycleAngleUnit();
            } else if (btn.dataset.action === 'cycle-display') {
                triggerHaptic();
                cycleDisplayFormat();
            } else if (btn.dataset.op !== undefined) {
                handleOperation(btn.dataset.op);
            }

            if (!isMobileViewport()) {
                inputDisplay.focus();
            }
        });

        // Menu Bar & Quick Header Icon Clicks
        document.querySelectorAll('[data-menu-action]').forEach(item => {
            item.addEventListener('click', () => {
                const action = item.dataset.menuAction;
                const val = item.dataset.menuValue;
                handleMenuAction(action, val);
            });
        });

        function isInputDirectlyEditable() {
            if (!inputDisplay || inputDisplay.readOnly) return false;
            const bar = inputDisplay.closest('.input-bar');
            if (bar && getComputedStyle(bar).display === 'none') return false;
            return true;
        }

        // Input Field Keyboard Listener
        inputDisplay.addEventListener('keydown', (e) => {
            if (!isInputDirectlyEditable()) return;
            if (document.querySelector('.modal-overlay.active')) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    closeModal();
                } else if (e.key === '?' && aboutModal?.classList.contains('active')) {
                    e.preventDefault();
                    e.stopPropagation();
                    closeModal();
                }
                return;
            }
            if (e.key === 'Enter' || e.key === '=') {
                e.preventDefault();
                processInputOrCommand(inputDisplay.value);
            } else if (e.key === '?' && !e.ctrlKey && !e.altKey && !e.metaKey) {
                e.preventDefault();
                e.stopPropagation();
                openModal(aboutModal);
            } else if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.altKey && !e.metaKey && engine.numberBase === 'DEC') {
                if (inputDisplay.value === '' || /^[-+]?(\d|\.)/.test(inputDisplay.value)) {
                    e.preventDefault();
                    handleOperation('NEG');
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                if (inputDisplay.value !== '') {
                    inputDisplay.value = '';
                    renderStackDisplay();
                } else {
                    engine.executeOperation('CLA');
                    showStatus('Cleared stack (⌘Z to undo)');
                    updateUI();
                }
            } else if (['+', '-', '*', '/'].includes(e.key)) {
                const val = inputDisplay.value;
                const isExponentSign = (e.key === '-' || e.key === '+') && /[eE]$/.test(val);
                if (!isExponentSign && (val === '' || !Number.isNaN(engine.parseInput(val)))) {
                    e.preventDefault();
                    handleOperation(e.key);
                }
            }
        });

        // Global Hotkeys & Mobile/Touch Hardware Keyboard Listener
        document.addEventListener('keydown', (e) => {
            // Undo / Redo / Palette / Log / Units / TVM / Copy X Global Shortcuts
            if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'u') {
                e.preventDefault();
                openUnitModal();
                return;
            }
            if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
                e.preventDefault();
                openTvmModal();
                return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                openPaletteModal();
                return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') {
                e.preventDefault();
                renderLogTable();
                openModal(logModal);
                return;
            }
            if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'c') {
                const hasSelection = window.getSelection && window.getSelection().toString().length > 0;
                if (!hasSelection && inputDisplay.value === '' && !document.querySelector('.modal-overlay.active') && engine.stack.count > 0) {
                    e.preventDefault();
                    const top = engine.formatNumber(engine.stack.peek());
                    copyToClipboard(top);
                    showStatus(`Copied X register (${top})`);
                    return;
                }
            }
            if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
                if (document.activeElement !== inputDisplay || !isInputDirectlyEditable() || inputDisplay.value === '') {
                    e.preventDefault();
                    handleOperation('UNDO');
                    return;
                }
            }
            if (((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'z') ||
                ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y')) {
                e.preventDefault();
                handleOperation('REDO');
                return;
            }

            if (document.querySelector('.modal-overlay.active')) {
                const focusedModalInput = document.activeElement?.closest('.modal-overlay.active') &&
                    ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);
                if (e.key === 'Escape') {
                    e.preventDefault();
                    closeModal();
                } else if (e.key === '?' && aboutModal?.classList.contains('active') && !focusedModalInput) {
                    e.preventDefault();
                    closeModal();
                }
                return;
            }

            // Function Keys for Base and Angle Units
            if (e.key === 'F5') { e.preventDefault(); setNumberBase('DEC'); return; }
            if (e.key === 'F6') { e.preventDefault(); setNumberBase('HEX'); return; }
            if (e.key === 'F7') { e.preventDefault(); setNumberBase('BIN'); return; }
            if (e.key === 'F8') { e.preventDefault(); setNumberBase('OCT'); return; }
            if (e.key === 'F9') { e.preventDefault(); setAngleUnit('RAD'); return; }
            if (e.key === 'F10') { e.preventDefault(); setAngleUnit('DEG'); return; }
            if (e.key === 'F11') { e.preventDefault(); setAngleUnit('GRAD'); return; }

            if ((document.activeElement !== inputDisplay || !isInputDirectlyEditable()) && !e.ctrlKey && !e.altKey && !e.metaKey) {
                if (e.key === '?') {
                    e.preventDefault();
                    openModal(aboutModal);
                } else if (e.key === 'Enter' || e.key === '=' || e.key === ' ') {
                    e.preventDefault();
                    processInputOrCommand(inputDisplay.value);
                } else if (e.key === 'Backspace') {
                    e.preventDefault();
                    handleOperation('BACKSPACE');
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    if (inputDisplay.value !== '') {
                        inputDisplay.value = '';
                        renderStackDisplay();
                    } else {
                        engine.executeOperation('CLA');
                        showStatus('Cleared stack (⌘Z to undo)');
                        updateUI();
                    }
                } else if (['+', '-', '*', '/'].includes(e.key)) {
                    const isExponentSign = (e.key === '-' || e.key === '+') && engine.numberBase === 'DEC' && /[eE]$/.test(inputDisplay.value);
                    e.preventDefault();
                    if (isExponentSign) {
                        inputDisplay.value += e.key;
                        renderStackDisplay();
                    } else {
                        handleOperation(e.key);
                    }
                } else if ((e.key === 'n' || e.key === 'N') && engine.numberBase === 'DEC') {
                    e.preventDefault();
                    handleOperation('NEG');
                } else if (/^[0-9]$/.test(e.key)) {
                    const d = parseInt(e.key, 10);
                    if ((engine.numberBase === 'BIN' && d > 1) || (engine.numberBase === 'OCT' && d > 7)) {
                        e.preventDefault();
                        return;
                    }
                    e.preventDefault();
                    appendDigit(e.key);
                } else if (e.key === '.') {
                    e.preventDefault();
                    appendDigit('.');
                } else if (/^[a-fA-F]$/.test(e.key) && engine.numberBase === 'HEX') {
                    e.preventDefault();
                    appendDigit(e.key.toUpperCase());
                } else if ((e.key === 'e' || e.key === 'E') && engine.numberBase === 'DEC') {
                    if (!isInputDirectlyEditable() || /^[-+]?(\d|\.)/.test(inputDisplay.value)) {
                        e.preventDefault();
                        appendDigit('EXP');
                    } else {
                        inputDisplay.focus();
                    }
                } else if (/^[a-zA-Z\/]$/.test(e.key) && isInputDirectlyEditable()) {
                    inputDisplay.focus();
                }
            }
        });
    }

    function setNumberBase(base) {
        if (inputDisplay.value.trim() !== '') {
            processInputOrCommand(inputDisplay.value);
        }
        engine.numberBase = base;
        updateUI();
    }

    function setAngleUnit(unit) {
        engine.angleUnit = unit;
        updateUI();
    }

    function handleMenuAction(action, val) {
        switch (action) {
            case 'undo':
                handleOperation('UNDO');
                break;
            case 'redo':
                handleOperation('REDO');
                break;
            case 'exec-op':
                if (val) handleOperation(val);
                break;
            case 'paste-stack':
                pasteToStack();
                break;
            case 'copy-stack': {
                const stackText = engine.stack.items.map(v => engine.formatNumber(v)).join('\n');
                copyToClipboard(stackText).then(() => showStatus('Full stack copied to clipboard'));
                break;
            }
            case 'copy-last': {
                if (engine.stack.count > 0) {
                    const top = engine.formatNumber(engine.stack.peek());
                    copyToClipboard(top).then(() => showStatus(`Copied X register (${top})`));
                }
                break;
            }
            case 'set-display':
                engine.displayType = val;
                updateUI();
                break;
            case 'set-stack-mode':
                if (val === 'UNLIMITED' || val === 'XYZT') {
                    engine.setStackMode(val);
                    inputDisplay.value = '';
                    updateUI();
                    showStatus(val === 'XYZT' ? 'Stack Mode: Classic 4-Level (XYZT)' : 'Stack Mode: Unlimited (HP-48)');
                }
                break;
            case 'show-decimal-modal':
                decimalInput.value = engine.decimalPlaces;
                openModal(decimalModal);
                break;
            case 'show-log':
                renderLogTable();
                openModal(logModal);
                break;
            case 'show-palette':
                openPaletteModal();
                break;
            case 'show-units':
                openUnitModal();
                break;
            case 'show-tvm':
                openTvmModal();
                break;
            case 'show-registers':
                openRegistersModal();
                break;
            case 'show-bits':
                openBitModal();
                break;
            case 'share-link':
                shareCalculationLink();
                break;
            case 'load-demo':
                loadDemoStack();
                break;
            case 'set-theme':
                setTheme(val);
                break;
            case 'toggle-theme':
                triggerHaptic();
                toggleTheme();
                break;
            case 'toggle-sound':
                toggleSound();
                break;
            case 'show-app-store':
                closeModal();
                openProModal();
                break;
            case 'pd-ai':
                window.RPNSmokeTest?.openPaintedDoor('ai_step_solver', 'mobile_menu');
                break;
            case 'pd-irr':
                window.RPNSmokeTest?.openPaintedDoor('irr_npv_amort', 'mobile_menu');
                break;
            case 'pd-complex':
                window.RPNSmokeTest?.openPaintedDoor('complex_ee_rf', 'mobile_menu');
                break;
            case 'pd-macros':
                window.RPNSmokeTest?.openPaintedDoor('macros_pdf_audit', 'mobile_menu');
                break;
            case 'pd-desktop':
                window.RPNSmokeTest?.openPaintedDoor('desktop_hud_app', 'mobile_menu');
                break;
            case 'open-calculators-hub': {
                const basePrefix = (window.RPN_PAGE_PRESET && window.RPN_PAGE_PRESET.basePrefix) ? window.RPN_PAGE_PRESET.basePrefix : './';
                window.location.href = `${basePrefix}calculators/`;
                break;
            }
            case 'show-about':
                openModal(aboutModal);
                break;
        }
    }

    function openModal(modal) {
        if (!modal) return;
        document.querySelectorAll('.modal-overlay.active').forEach(m => {
            if (m !== modal) m.classList.remove('active');
        });
        modal.classList.add('active');
    }

    function closeModal() {
        document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
        if (!isMobileViewport()) {
            inputDisplay.focus();
        }
    }

    document.querySelectorAll('.modal-close-btn, .modal-close-btn-action, .modal-backdrop').forEach(btn => {
        btn.addEventListener('click', closeModal);
    });

    document.getElementById('saveDecimalBtn')?.addEventListener('click', () => {
        const val = parseInt(decimalInput.value, 10);
        if (!isNaN(val) && val >= 0 && val <= 15) {
            engine.decimalPlaces = val;
            closeModal();
            updateUI();
        }
    });

    document.getElementById('clearLogBtn')?.addEventListener('click', () => {
        engine.history = [];
        persistState();
        renderLogTable();
    });

    document.getElementById('copyLogBtn')?.addEventListener('click', () => {
        const rows = engine.history.map(h => `${h.time}\t${h.operation}\t${(h.operands || []).join(', ')}\t${h.result}`);
        const text = rows.length > 0
            ? `# TrueCalc RPN Tape — https://truecalc.online\n${rows.join('\n')}`
            : '';
        if (window.RPNAnalytics && typeof window.RPNAnalytics.track === 'function') {
            window.RPNAnalytics.track('share_copy_tape', { count: engine.history.length });
        }
        copyToClipboard(text).then(() => showStatus('Calculation tape copied to clipboard'));
    });

    /* --- Viral Shareable PNG Calculation Card --- */
    function exportCalculationCardPng() {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = 880;
            canvas.height = 520;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;

            // Anodized Obsidian gradient background
            const bg = ctx.createLinearGradient(0, 0, 880, 520);
            bg.addColorStop(0, '#0f131c');
            bg.addColorStop(1, '#171d2b');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, 880, 520);

            // Outer cyan-tinted border
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
            ctx.lineWidth = 2;
            ctx.strokeRect(18, 18, 844, 484);

            // Header bar
            ctx.fillStyle = '#38bdf8';
            ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.fillText('TrueCalc RPN — Calculation Card', 44, 64);

            const modeLabel = `${engine.numberBase} · ${engine.angleUnit} · ${engine.wordSign}${engine.wordSize}`;
            ctx.fillStyle = '#fbbf24';
            ctx.font = '700 14px "SFMono-Regular", Consolas, monospace';
            const modeWidth = ctx.measureText(modeLabel).width;
            ctx.fillText(modeLabel, 836 - modeWidth, 62);

            ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(44, 82);
            ctx.lineTo(836, 82);
            ctx.stroke();

            // Stack panel (T / Z / Y / X)
            ctx.fillStyle = 'rgba(9, 13, 20, 0.9)';
            ctx.fillRect(44, 102, 792, 162);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
            ctx.strokeRect(44, 102, 792, 162);

            const items = engine.stack.items || [];
            const fmt = (idx) => (idx < items.length ? String(engine.formatNumber(items[idx])) : '0');
            const regs = [
                { label: 'T:', val: fmt(3), xRow: false },
                { label: 'Z:', val: fmt(2), xRow: false },
                { label: 'Y:', val: fmt(1), xRow: false },
                { label: 'X:', val: fmt(0), xRow: true }
            ];
            regs.forEach((reg, i) => {
                const y = 136 + i * 36;
                ctx.fillStyle = reg.xRow ? '#f59e0b' : '#64748b';
                ctx.font = reg.xRow
                    ? '700 18px "SFMono-Regular", Consolas, monospace'
                    : '600 16px "SFMono-Regular", Consolas, monospace';
                ctx.fillText(reg.label, 66, y);

                ctx.fillStyle = reg.xRow ? '#38bdf8' : '#e2e8f0';
                ctx.font = reg.xRow
                    ? '800 21px "SFMono-Regular", Consolas, monospace'
                    : '600 17px "SFMono-Regular", Consolas, monospace';
                const clipped = reg.val.length > 52 ? `${reg.val.slice(0, 49)}...` : reg.val;
                const vw = ctx.measureText(clipped).width;
                ctx.fillText(clipped, 814 - vw, y);
            });

            // Recent calculation tape (up to 5 rows)
            ctx.fillStyle = '#94a3b8';
            ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.fillText('RECENT CALCULATION TAPE', 44, 296);

            const recent = engine.history.slice(0, 5);
            if (recent.length === 0) {
                ctx.fillStyle = '#64748b';
                ctx.font = '500 14px "SFMono-Regular", Consolas, monospace';
                ctx.fillText('Run any calculation to populate your shareable RPN tape.', 44, 330);
            } else {
                recent.forEach((h, i) => {
                    const y = 328 + i * 26;
                    ctx.fillStyle = '#94a3b8';
                    ctx.font = '600 13px "SFMono-Regular", Consolas, monospace';
                    const ops = (h.operands || []).slice(0, 3).join(', ');
                    const left = `${h.operation}${ops ? ` (${ops})` : ''}`;
                    ctx.fillText(left.length > 58 ? `${left.slice(0, 55)}...` : left, 44, y);

                    ctx.fillStyle = '#e2e8f0';
                    const resText = String(h.result || '');
                    const resClip = resText.length > 26 ? `${resText.slice(0, 23)}...` : resText;
                    const rw = ctx.measureText(resClip).width;
                    ctx.fillText(resClip, 836 - rw, y);
                });
            }

            // Attribution footer
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
            ctx.beginPath();
            ctx.moveTo(44, 456);
            ctx.lineTo(836, 456);
            ctx.stroke();

            ctx.fillStyle = '#cbd5e1';
            ctx.font = '600 14px "SFMono-Regular", Consolas, monospace';
            ctx.fillText('Verify & run live RPN stack → https://truecalc.online', 44, 484);

            const dataUrl = canvas.toDataURL('image/png');
            window.__lastExportedCardDataUrl = dataUrl;

            const link = document.createElement('a');
            link.download = 'truecalc-rpn-card.png';
            link.href = dataUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            if (window.RPNAnalytics && typeof window.RPNAnalytics.track === 'function') {
                window.RPNAnalytics.track('share_tape_png', { count: engine.history.length });
            }
            showStatus('Downloaded TrueCalc PNG calculation card ✓');
            return dataUrl;
        } catch (e) {
            showStatus('Could not export PNG calculation card');
            return null;
        }
    }

    document.getElementById('downloadTapeCardBtn')?.addEventListener('click', () => {
        triggerHaptic();
        exportCalculationCardPng();
    });

    /* --- Shareable Calculation URL (#s=...) --- */
    function toUrlBase64(str) {
        const bytes = new TextEncoder().encode(str);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function fromUrlBase64(b64) {
        const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new TextDecoder().decode(bytes);
    }

    function shareCalculationLink() {
        try {
            const payload = engine.exportShareData();
            const encoded = toUrlBase64(JSON.stringify(payload));
            const url = `${window.location.origin}${window.location.pathname}#s=${encoded}`;
            copyToClipboard(url);
            if (window.RPNAnalytics && typeof window.RPNAnalytics.track === 'function') {
                window.RPNAnalytics.track('share_calculation_link');
            }
            showStatus('Copied shareable calculation link');
            return url;
        } catch (e) {
            showStatus('Could not generate share link');
            return null;
        }
    }

    function loadSharedStateFromHash() {
        const hash = window.location.hash || '';
        if (!hash.startsWith('#s=')) return false;
        try {
            const jsonStr = fromUrlBase64(hash.slice(3));
            const parsed = JSON.parse(jsonStr);
            if (engine.importShareData(parsed)) {
                history.replaceState(null, '', window.location.pathname + window.location.search);
                showStatus('Loaded shared calculation');
                return true;
            }
        } catch (e) {
            console.warn('Invalid shared state hash:', e);
        }
        return false;
    }

    document.getElementById('shareTapeBtn')?.addEventListener('click', () => {
        triggerHaptic();
        shareCalculationLink();
    });

    /* --- Pro License Key Activation & Restore (Dodo Payments / Ed25519 Offline) --- */
    document.getElementById('activateLicenseBtn')?.addEventListener('click', async () => {
        const input = document.getElementById('proLicenseInput');
        const msg = document.getElementById('licenseStatusMsg');
        const btn = document.getElementById('activateLicenseBtn');
        const key = (input?.value || '').trim();
        if (!key) {
            if (msg) {
                msg.textContent = 'Enter your Dodo license key or RPN1 token.';
                msg.className = 'license-status-msg is-error';
            }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
        if (msg) {
            msg.textContent = 'Verifying license…';
            msg.className = 'license-status-msg';
        }
        try {
            const res = window.RPNBilling
                ? await window.RPNBilling.activateLicenseKey(key)
                : { success: false, error: 'Billing module unavailable.' };
            if (!res.success) {
                if (msg) {
                    msg.textContent = res.error || 'Invalid license key.';
                    msg.className = 'license-status-msg is-error';
                }
                return;
            }
            ProManager.unlock(key);
            if (msg) {
                msg.textContent = 'Pro Lifetime unlocked! All ads removed.';
                msg.className = 'license-status-msg is-success';
            }
            showStatus('RPN Calculator Pro Lifetime activated ✓');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Activate'; }
        }
    });

    document.getElementById('restorePurchaseBtn')?.addEventListener('click', async () => {
        const msg = document.getElementById('licenseStatusMsg');
        if (window.RPNBilling && typeof window.RPNBilling.restorePurchases === 'function') {
            const restored = await window.RPNBilling.restorePurchases();
            if (restored) {
                ProManager.unlock('RESTORED_IAP');
                showStatus('Pro purchase restored!');
                return;
            }
        }
        if (ProManager.isUnlocked()) {
            syncProUI();
            if (msg) {
                msg.textContent = 'Pro is already active on this device.';
                msg.className = 'license-status-msg is-success';
            }
        } else if (msg) {
            msg.textContent = 'No active purchase found on this device.';
            msg.className = 'license-status-msg';
        }
    });

    /* --- 7. Engineering Unit Converter Modal --- */
    function getUnitCurrentX() {
        const raw = inputDisplay.value.trim();
        if (raw !== '') {
            const p = engine.parseInput(raw);
            if (!Number.isNaN(p)) return p;
        }
        return engine.stack.count > 0 ? engine.stack.peek() : 0;
    }

    function renderUnitCategories() {
        if (!unitCategoryStrip) return;
        const cats = ['All', ...new Set(engine.unitConversions.map(u => u.category))];
        unitCategoryStrip.innerHTML = '';
        cats.forEach(cat => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'unit-cat-chip' + (cat === activeUnitCategory ? ' active' : '');
            btn.textContent = cat;
            btn.addEventListener('click', () => {
                activeUnitCategory = cat;
                renderUnitCategories();
                renderUnitList(unitSearchInput?.value || '');
            });
            unitCategoryStrip.appendChild(btn);
        });
    }

    function getRecentConversions() {
        try {
            const raw = localStorage.getItem('rpn_recent_convs');
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.filter(id => typeof id === 'string').slice(0, 3) : [];
        } catch (e) {
            return [];
        }
    }

    function recordRecentConversion(convId) {
        if (!convId) return;
        try {
            const prev = getRecentConversions().filter(id => id !== convId);
            prev.unshift(convId);
            localStorage.setItem('rpn_recent_convs', JSON.stringify(prev.slice(0, 3)));
        } catch (e) {}
    }

    function createUnitRowElement(u, xVal, isRecent = false) {
        const el = document.createElement('div');
        el.className = 'palette-item' + (isRecent ? ' unit-recent-item' : '');
        el.dataset.convId = u.id;
        let preview = '—';
        if (!u.domainCheck || !u.domainCheck(xVal)) {
            const v = engine.cleanFloat(u.fn(xVal));
            preview = isFinite(v) ? `${engine.formatNumber(v)} ${u.to}` : 'Overflow';
        } else {
            preview = 'N/A';
        }
        el.innerHTML = `
            <div class="palette-item-left">
                <span class="palette-symbol">${isRecent ? '★ ' : ''}${u.from}→${u.to}</span>
                <span class="palette-title">${u.label}</span>
            </div>
            <span class="unit-preview-val">${preview}</span>
        `;
        el.addEventListener('click', () => {
            if (!ProManager.consumeUse('units')) return;
            recordRecentConversion(u.id);
            if (engine.stackMode !== 'XYZT' && engine.stack.count === 0 && inputDisplay.value.trim() === '') {
                engine.pushValue(0);
            }
            closeModal();
            handleOperation(`CONV_${u.id}`);
        });
        return el;
    }

    function renderUnitList(query = '') {
        if (!unitList) return;
        const xValRaw = getUnitCurrentX();
        const xVal = engine.toFloat(xValRaw);
        if (unitCurrentXLabel) {
            unitCurrentXLabel.textContent = engine.formatNumber(xValRaw);
        }
        if (unitProHint) {
            if (MONETIZATION_CONFIG.enforceProGate && !ProManager.isUnlocked()) {
                const rem = Math.max(0, MONETIZATION_CONFIG.trialUsesPerFeature - ProManager.getTrialCount('units'));
                unitProHint.textContent = `${rem} free preview conversions remaining · Pro (${getActiveCohort().label}) unlocks unlimited`;
            } else {
                unitProHint.textContent = 'Click any row to replace X with converted value (Undoable)';
            }
        }

        const q = query.trim().toLowerCase();
        const filtered = engine.unitConversions.filter(u => {
            if (activeUnitCategory !== 'All' && u.category !== activeUnitCategory) return false;
            if (!q) return true;
            return `${u.label} ${u.from} ${u.to} ${u.category}`.toLowerCase().includes(q);
        });

        unitList.innerHTML = '';
        if (filtered.length === 0) {
            unitList.innerHTML = '<div style="padding:18px; text-align:center; color:var(--text-muted); font-size:12.5px;">No matching unit conversions found.</div>';
            return;
        }

        if (activeUnitCategory === 'All' && q === '') {
            const recentIds = getRecentConversions();
            const recentItems = recentIds
                .map(id => engine.unitConversions.find(u => u.id === id))
                .filter(Boolean);
            if (recentItems.length > 0) {
                const header = document.createElement('div');
                header.className = 'unit-section-header';
                header.textContent = '★ Recent Conversions';
                unitList.appendChild(header);
                recentItems.forEach(u => unitList.appendChild(createUnitRowElement(u, xVal, true)));
                const allHeader = document.createElement('div');
                allHeader.className = 'unit-section-header';
                allHeader.textContent = 'All Conversions';
                unitList.appendChild(allHeader);
            }
        }

        filtered.forEach(u => unitList.appendChild(createUnitRowElement(u, xVal, false)));
    }

    function openUnitModal() {
        renderUnitCategories();
        if (unitSearchInput) unitSearchInput.value = '';
        renderUnitList('');
        openModal(unitModal);
        if (!isMobileViewport() && unitSearchInput) {
            unitSearchInput.focus();
            setTimeout(() => unitSearchInput.focus(), 40);
        }
    }

    unitSearchInput?.addEventListener('input', () => {
        renderUnitList(unitSearchInput.value);
    });

    /* --- 8. Financial TVM Solver Modal (HP-12C Style) --- */
    function setTvmTiming(isBeg) {
        tvmIsBegin = Boolean(isBeg);
        document.getElementById('tvmEndBtn')?.classList.toggle('active', !tvmIsBegin);
        document.getElementById('tvmBegBtn')?.classList.toggle('active', tvmIsBegin);
    }

    function getTvmInputs() {
        return {
            n: parseFloat(document.getElementById('tvmInputN')?.value || '0') || 0,
            iyr: parseFloat(document.getElementById('tvmInputIYR')?.value || '0') || 0,
            pv: parseFloat(document.getElementById('tvmInputPV')?.value || '0') || 0,
            pmt: parseFloat(document.getElementById('tvmInputPMT')?.value || '0') || 0,
            fv: parseFloat(document.getElementById('tvmInputFV')?.value || '0') || 0,
            pyr: parseFloat(tvmPyrInput?.value || '12') || 12,
            isBegin: tvmIsBegin
        };
    }

    function openTvmModal() {
        if (tvmStatusMsg) {
            if (MONETIZATION_CONFIG.enforceProGate && !ProManager.isUnlocked()) {
                const rem = Math.max(0, MONETIZATION_CONFIG.trialUsesPerFeature - ProManager.getTrialCount('tvm'));
                tvmStatusMsg.textContent = `${rem} free preview solves left`;
                tvmStatusMsg.className = 'tvm-status';
            } else {
                tvmStatusMsg.textContent = '';
            }
        }
        openModal(tvmModal);
    }

    document.querySelectorAll('[data-tvm-timing]').forEach(btn => {
        btn.addEventListener('click', () => {
            triggerHaptic();
            setTvmTiming(btn.dataset.tvmTiming === 'BEG');
        });
    });

    document.getElementById('tvmPresetMortgage')?.addEventListener('click', () => {
        document.getElementById('tvmPyrInput').value = '12';
        document.getElementById('tvmInputN').value = '360';
        document.getElementById('tvmInputIYR').value = '6';
        document.getElementById('tvmInputPV').value = '300000';
        document.getElementById('tvmInputPMT').value = '0';
        document.getElementById('tvmInputFV').value = '0';
        setTvmTiming(false);
        if (tvmStatusMsg) { tvmStatusMsg.textContent = 'Loaded 30yr @ 6% $300k — tap Solve on PMT'; tvmStatusMsg.className = 'tvm-status'; }
    });

    document.getElementById('tvmPresetSavings')?.addEventListener('click', () => {
        document.getElementById('tvmPyrInput').value = '12';
        document.getElementById('tvmInputN').value = '240';
        document.getElementById('tvmInputIYR').value = '7';
        document.getElementById('tvmInputPV').value = '-10000';
        document.getElementById('tvmInputPMT').value = '-500';
        document.getElementById('tvmInputFV').value = '0';
        setTvmTiming(false);
        if (tvmStatusMsg) { tvmStatusMsg.textContent = 'Loaded 20yr @ 7% savings — tap Solve on FV'; tvmStatusMsg.className = 'tvm-status'; }
    });

    document.getElementById('tvmClearBtn')?.addEventListener('click', () => {
        ['N', 'IYR', 'PV', 'PMT', 'FV'].forEach(k => {
            const el = document.getElementById(`tvmInput${k}`);
            if (el) el.value = '0';
        });
        if (tvmStatusMsg) { tvmStatusMsg.textContent = 'Cleared TVM registers'; tvmStatusMsg.className = 'tvm-status'; }
    });

    document.querySelectorAll('[data-tvm-pull]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.tvmPull;
            const input = document.getElementById(`tvmInput${key}`);
            if (input) {
                const v = engine.stack.count > 0 ? engine.stack.peek() : 0;
                input.value = String(v);
                triggerHaptic();
            }
        });
    });

    document.querySelectorAll('[data-tvm-push]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.tvmPush;
            const v = parseFloat(document.getElementById(`tvmInput${key}`)?.value || '0');
            if (!isNaN(v) && isFinite(v)) {
                triggerHaptic(true);
                engine.pushValue(v);
                engine.logOperation(`TVM ${key}`, [], v);
                updateUI();
                if (tvmStatusMsg) { tvmStatusMsg.textContent = `Pushed ${key} = ${engine.formatNumber(v)} to X`; tvmStatusMsg.className = 'tvm-status'; }
            }
        });
    });

    document.querySelectorAll('[data-tvm-solve]').forEach(btn => {
        btn.addEventListener('click', () => {
            if (!ProManager.consumeUse('tvm')) return;
            triggerHaptic(true);
            const solveFor = btn.dataset.tvmSolve;
            const res = engine.solveTVM({ ...getTvmInputs(), solveFor });
            if (!res.success) {
                if (tvmStatusMsg) { tvmStatusMsg.textContent = res.error; tvmStatusMsg.className = 'tvm-status is-error'; }
                return;
            }
            const displayVal = (solveFor === 'PV' || solveFor === 'PMT' || solveFor === 'FV')
                ? Number(res.value.toFixed(2))
                : Number(res.value.toFixed(6));
            const input = document.getElementById(`tvmInput${solveFor}`);
            if (input) input.value = String(displayVal);
            engine.logOperation(`TVM ${solveFor}`, [], res.value);
            persistState();
            if (tvmStatusMsg) { tvmStatusMsg.textContent = `Solved ${solveFor} = ${displayVal.toLocaleString()}`; tvmStatusMsg.className = 'tvm-status'; }
        });
    });

    /* --- 9. Memory Registers Drawer (R0–R9) --- */
    function renderRegistersList() {
        if (!registersList) return;
        registersList.innerHTML = '';
        for (let i = 0; i <= 9; i++) {
            const key = String(i);
            const hasVal = engine.isValidStackVal(engine.registers[key]);
            const valText = hasVal ? engine.formatNumber(engine.registers[key]) : 'Empty';
            const row = document.createElement('div');
            row.className = 'reg-row';
            row.innerHTML = `
                <span class="reg-idx">R${i}${i === 0 ? '*' : ''}</span>
                <span class="reg-val${hasVal ? '' : ' is-empty'}">${valText}</span>
                <button type="button" class="ui-btn" data-reg-sto="${i}">STO X</button>
                <button type="button" class="ui-btn ui-btn-primary" data-reg-rcl="${i}" ${hasVal ? '' : 'disabled'}>RCL</button>
                <button type="button" class="ui-btn ui-btn-danger-ghost" data-reg-clr="${i}" ${hasVal ? '' : 'disabled'}>×</button>
            `;
            row.querySelector('[data-reg-sto]')?.addEventListener('click', () => {
                handleOperation(`STO_${i}`);
                renderRegistersList();
            });
            row.querySelector('[data-reg-rcl]')?.addEventListener('click', () => {
                handleOperation(`RCL_${i}`);
                closeModal();
            });
            row.querySelector('[data-reg-clr]')?.addEventListener('click', () => {
                handleOperation(`CLR_R${i}`);
                renderRegistersList();
            });
            registersList.appendChild(row);
        }
    }

    function openRegistersModal() {
        renderRegistersList();
        openModal(registersModal);
    }

    document.getElementById('clearAllRegsBtn')?.addEventListener('click', () => {
        engine.saveSnapshot();
        engine.registers = {};
        engine.logOperation('CLR REGS', [], null);
        renderRegistersList();
        updateUI();
        showStatus('Cleared all registers (Undo to restore)');
    });

    /* --- 10. Programmer 8/16/32/64-Bit Inspector Modal --- */
    function maskInspectorBigInt(val) {
        return engine.isSignedInt
            ? BigInt.asIntN(engine.wordSize, val)
            : BigInt.asUintN(engine.wordSize, val);
    }

    function renderBitInspector() {
        const w = engine.wordSize;
        const unsignedVal = BigInt.asUintN(w, bitInspectorValue);
        const signedOrUnsigned = maskInspectorBigInt(bitInspectorValue);

        document.querySelectorAll('#bitWordSizeRow [data-word-size]').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.dataset.wordSize, 10) === w);
        });
        if (bitSignToggleBtn) {
            bitSignToggleBtn.textContent = engine.isSignedInt ? "Signed (2's)" : 'Unsigned';
        }

        const decEl = document.getElementById('bitReadoutDec');
        const hexEl = document.getElementById('bitReadoutHex');
        const octEl = document.getElementById('bitReadoutOct');
        const binEl = document.getElementById('bitReadoutBin');
        if (decEl) decEl.textContent = signedOrUnsigned.toString(10);
        if (hexEl) hexEl.textContent = '0x' + unsignedVal.toString(16).toUpperCase();
        if (octEl) octEl.textContent = '0o' + unsignedVal.toString(8);
        if (binEl) binEl.textContent = engine.groupBaseDigits(unsignedVal.toString(2));

        if (bitNoteMsg) {
            const safeMax = BigInt(Number.MAX_SAFE_INTEGER);
            const safeMin = BigInt(Number.MIN_SAFE_INTEGER);
            if (signedOrUnsigned > safeMax || signedOrUnsigned < safeMin) {
                bitNoteMsg.textContent = `Exact ${w}-bit ${engine.isSignedInt ? 'signed' : 'unsigned'} BigInt mode (full 64-bit precision preserved)`;
            } else {
                bitNoteMsg.textContent = `${w}-bit ${engine.isSignedInt ? 'signed' : 'unsigned'} view`;
            }
        }

        if (!bitGrid) return;
        bitGrid.innerHTML = '';
        for (let high = w - 1; high >= 0; high -= 4) {
            const low = Math.max(0, high - 3);
            const nibble = document.createElement('div');
            nibble.className = 'bit-nibble';
            const cells = document.createElement('div');
            cells.className = 'bit-nibble-cells';
            for (let b = high; b >= low; b--) {
                const isOn = ((unsignedVal >> BigInt(b)) & 1n) === 1n;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'bit-cell' + (isOn ? ' bit-on' : '');
                btn.dataset.bit = String(b);
                btn.textContent = isOn ? '1' : '0';
                btn.title = `Bit ${b}`;
                btn.addEventListener('click', () => {
                    triggerHaptic();
                    bitInspectorValue = unsignedVal ^ (1n << BigInt(b));
                    renderBitInspector();
                });
                cells.appendChild(btn);
            }
            const lbl = document.createElement('div');
            lbl.className = 'bit-nibble-label';
            lbl.innerHTML = `<span>${high}</span><span>${low}</span>`;
            nibble.appendChild(cells);
            nibble.appendChild(lbl);
            bitGrid.appendChild(nibble);
        }
    }

    function openBitModal() {
        if (!ProManager.consumeUse('bits')) return;
        const rawX = engine.stack.count > 0 ? engine.stack.peek() : 0;
        if (typeof rawX === 'bigint') {
            bitInspectorValue = rawX;
        } else {
            const x = Math.trunc(rawX);
            bitInspectorValue = Number.isFinite(x) ? BigInt(x) : 0n;
        }
        renderBitInspector();
        openModal(bitModal);
    }

    document.querySelectorAll('#bitWordSizeRow [data-word-size]').forEach(btn => {
        btn.addEventListener('click', () => {
            triggerHaptic();
            engine.wordSize = parseInt(btn.dataset.wordSize, 10);
            updateUI();
            renderBitInspector();
        });
    });

    bitSignToggleBtn?.addEventListener('click', () => {
        triggerHaptic();
        engine.isSignedInt = !engine.isSignedInt;
        updateUI();
        renderBitInspector();
    });

    document.getElementById('bitZeroBtn')?.addEventListener('click', () => {
        triggerHaptic();
        bitInspectorValue = 0n;
        renderBitInspector();
    });

    document.getElementById('bitInvertBtn')?.addEventListener('click', () => {
        triggerHaptic();
        bitInspectorValue = ~BigInt.asUintN(engine.wordSize, bitInspectorValue);
        renderBitInspector();
    });

    document.getElementById('bitApplyBtn')?.addEventListener('click', () => {
        const res = engine.maskBitwiseResult(bitInspectorValue);
        if (res.error) {
            showStatus(res.error);
            if (bitNoteMsg) bitNoteMsg.textContent = res.error;
            return;
        }
        triggerHaptic(true);
        engine.saveSnapshot();
        if (engine.stack.count > 0) engine.stack.pop();
        engine.stack.push(res.value);
        engine.logOperation(`BIT ${engine.isSignedInt ? 'S' : 'U'}${engine.wordSize}`, [], res.value);
        closeModal();
        updateUI();
    });

    function renderLogTable() {
        if (!logTableBody) return;
        logTableBody.innerHTML = '';
        if (engine.history.length === 0) {
            logTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding: 24px; color: var(--text-muted);">Calculation tape is empty. Perform an operation to record entries.</td></tr>';
            return;
        }

        engine.history.forEach(entry => {
            const tr = document.createElement('tr');
            const hasNumericResult = engine.isValidStackVal(entry.rawResult);
            if (hasNumericResult) {
                tr.className = 'log-row-interactive';
                tr.title = `Click to push ${entry.result} onto stack`;
            }

            tr.innerHTML = `
                <td>${entry.time || ''}</td>
                <td><strong>${entry.operation || ''}</strong></td>
                <td>${(entry.operands || []).join(', ')}</td>
                <td class="log-result-cell">${entry.result || ''}</td>
            `;

            if (hasNumericResult) {
                tr.addEventListener('click', () => {
                    triggerHaptic(true);
                    engine.pushValue(entry.rawResult);
                    closeModal();
                    showStatus(`Pushed tape result ${entry.result} to X register`);
                    updateUI();
                });
            }

            logTableBody.appendChild(tr);
        });
    }

    const isMobileViewport = () => window.innerWidth < 600 || ('ontouchstart' in window && window.innerWidth < 900);

    function syncInputMode() {
        if (!inputDisplay) return;
        if (isMobileViewport()) {
            inputDisplay.setAttribute('inputmode', 'none');
            inputDisplay.setAttribute('readonly', 'readonly');
        } else {
            inputDisplay.removeAttribute('inputmode');
            inputDisplay.removeAttribute('readonly');
        }
    }

    function applySeoPagePreset() {
        const preset = window.RPN_PAGE_PRESET;
        if (!preset || typeof preset !== 'object') return;
        if (preset.numberBase && ['DEC', 'HEX', 'BIN', 'OCT'].includes(preset.numberBase)) {
            engine.numberBase = preset.numberBase;
        }
        if (preset.angleUnit && ['DEG', 'RAD', 'GRAD'].includes(preset.angleUnit)) {
            engine.angleUnit = preset.angleUnit;
        }
        if (preset.displayType && ['Standard', 'Fixed', 'Scientific', 'Engineering', 'Grouped'].includes(preset.displayType)) {
            engine.displayType = preset.displayType;
        }
        if (typeof preset.decimalPlaces === 'number' && preset.decimalPlaces >= 0 && preset.decimalPlaces <= 15) {
            engine.decimalPlaces = preset.decimalPlaces;
        }
        if ([8, 16, 32, 64].includes(preset.wordSize)) {
            engine.wordSize = preset.wordSize;
        }
        if (typeof preset.isSignedInt === 'boolean') {
            engine.isSignedInt = preset.isSignedInt;
        }
        if (Array.isArray(preset.demoStack) && preset.demoStack.length > 0) {
            engine.stack.clear();
            preset.demoStack.forEach(item => {
                if (typeof item === 'string' && item.startsWith('__bi:')) {
                    try { engine.stack.push(engine.normalizeStackValue(BigInt(item.slice(5)))); } catch (e) {}
                } else if (typeof item === 'number' && Number.isFinite(item)) {
                    engine.stack.push(item);
                }
            });
        }
        if (preset.statusHint) {
            setTimeout(() => showStatus(preset.statusHint), 250);
        }
        window.RPNLoadWorkedExample = () => {
            triggerHaptic(true);
            applySeoPagePreset();
            updateUI();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };
    }

    let lastWasMobilePortrait = isMobilePortrait();

    function init() {
        loadSettingsAndState();
        const loadedHash = loadSharedStateFromHash();
        if (!loadedHash && window.RPN_PAGE_PRESET) {
            applySeoPagePreset();
        }
        window.addEventListener('hashchange', () => {
            if (loadSharedStateFromHash()) {
                updateUI();
            }
            if (window.RPNBilling && typeof window.RPNBilling.checkUrlActivation === 'function') {
                window.RPNBilling.checkUrlActivation().then(ok => {
                    if (ok) {
                        syncProUI();
                        showStatus('RPN Calculator Pro Lifetime activated ✓');
                    }
                });
            }
        });
        if (window.RPNBilling && typeof window.RPNBilling.checkUrlActivation === 'function') {
            window.RPNBilling.checkUrlActivation().then(ok => {
                if (ok) {
                    syncProUI();
                    showStatus('RPN Calculator Pro Lifetime activated ✓');
                }
            });
        }
        syncInputMode();
        window.addEventListener('resize', () => {
            syncInputMode();
            const nowMP = isMobilePortrait();
            if (nowMP !== lastWasMobilePortrait) {
                lastWasMobilePortrait = nowMP;
                updateUI();
            } else if (nowMP) {
                syncMobileStackRowHeight();
            }
        });
        setupEventListeners();
        setupResizeGrip();
        updateUI();
        syncProUI();

        if (window.ResizeObserver && stackContainer) {
            const ro = new ResizeObserver(() => {
                syncMobileStackRowHeight();
                stackContainer.scrollTop = stackContainer.scrollHeight;
            });
            ro.observe(stackContainer);
        }

        if (!isMobileViewport()) {
            inputDisplay.focus();
        }
    }

    init();
});
