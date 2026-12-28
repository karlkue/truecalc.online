/**
 * RPN Calculator Pro — 5-Way "Painted-Door" Demand Tournament & Waitlist Capture.
 *
 * Tracks which candidate Pro features users actually click across SEO hubs and
 * captures Founding Member 50%-off waitlist emails straight into a free Google Sheet
 * (via Google Apps Script webhook — see scripts/google-sheets-waitlist.gs).
 */

(function () {
    'use strict';

    // Paste your deployed Google Apps Script Web App URL here (zero cost, saves to Google Drive)
    const WAITLIST_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwYVpCjWbErDtpZ-EI3ihsnKb3rMIDmST-Ph6lhZpvs_AB2cbJtq1D8mPu_5IjZJfqm/exec';

    const PAINTED_DOOR_FEATURES = {
        irr_npv_amort: {
            id: 'irr_npv_amort',
            hub: 'finance',
            badge: 'FINANCE 12C LAB',
            title: 'Cash-Flow IRR/NPV & Printable Amortization',
            subtitle: 'Coming first if voted #1 by users — claim 50% off Founding Member access.',
            bullets: [
                'Uneven cash-flow registers (CF0, CFj, Nj) with exact NPV & IRR solver',
                'Full monthly & annual loan amortization schedule exportable to CSV / PDF',
                'Bond Price, Yield-to-Maturity (YTM) & Date Delta (ΔDYS) keys'
            ]
        },
        ai_step_solver: {
            id: 'ai_step_solver',
            hub: 'ai',
            badge: 'AI RPN HELPER',
            title: 'AI Formula & Word-Problem → Step-by-Step RPN',
            subtitle: 'Turn any textbook, CFA, or datasheet equation into clean RPN keystrokes.',
            bullets: [
                'Paste any formula or word problem and inspect every stack push & pop',
                'Automatic dimensional & unit sanity checks before you trust the answer',
                'One-tap load into the live X/Y/Z/T stack as a reusable macro'
            ]
        },
        complex_ee_rf: {
            id: 'complex_ee_rf',
            hub: 'engineering',
            badge: 'EE & RF LAB',
            title: 'Complex Phasors (a+bi / r∠θ) & Z1 || Z2',
            subtitle: 'Built for electrical, RF, and PCB engineers who miss their HP 42S.',
            bullets: [
                'Native rectangular & polar complex arithmetic across +, −, ×, ÷, √, ln',
                'Dedicated 1-tap parallel impedance key: Z1 || Z2 = (Z1·Z2)/(Z1+Z2)',
                'Instant Smith-chart & AC reactance / phase-angle conversions'
            ]
        },
        macros_pdf_audit: {
            id: 'macros_pdf_audit',
            hub: 'workflow',
            badge: 'PRO WORKFLOW',
            title: 'Programmable RPN Macros & PDF Audit Sheets',
            subtitle: 'Save your daily formulas once and export clean sign-off sheets.',
            bullets: [
                'Record any RPN key sequence into a custom 1-tap softkey button (PRGM)',
                'Export timestamped PDF, PNG & Markdown calculation tapes for PRs or reports',
                'Include shareable live-stack links colleagues can verify in one click'
            ]
        },
        desktop_hud_app: {
            id: 'desktop_hud_app',
            hub: 'desktop',
            badge: 'DESKTOP HUD',
            title: 'macOS & Windows ⌥Space Menu-Bar App',
            subtitle: 'Summon your RPN stack anywhere over VS Code, KiCad, Altium, or Excel.',
            bullets: [
                'Instant global hotkey (⌥Space / Ctrl+Shift+Space) with <25 MB RAM footprint',
                'Always-on-top mini stack window with 1-key copy-and-dismiss workflow',
                '100% offline native binary with zero telemetry'
            ]
        },
        pro_early_bird: {
            id: 'pro_early_bird',
            hub: 'core',
            badge: 'FOUNDING MEMBER',
            title: 'Lock In Your Launch Price (50% Off First Unlock)',
            subtitle: 'Web checkout opens shortly — drop your email for instant launch access.',
            bullets: [
                '100% ad-free across every calculator mode & SEO tool',
                'Unlimited Engineering Unit Converter, TVM Solver & 64-Bit Inspector',
                'Priority early-access key delivered directly to your inbox'
            ]
        }
    };

    let activeFeatureId = 'irr_npv_amort';
    let activeSource = 'unknown';

    function getCohortInfo() {
        if (window.RPNBilling && typeof window.RPNBilling.getAssignedCohort === 'function') {
            return window.RPNBilling.getAssignedCohort();
        }
        return { id: 'A', price: 1.99, label: '$1.99' };
    }

    function getSeoSlug() {
        return (window.RPN_PAGE_PRESET && window.RPN_PAGE_PRESET.slug) ? String(window.RPN_PAGE_PRESET.slug) : 'home';
    }

    function incrementLocalClick(featureId) {
        try {
            const raw = localStorage.getItem('rpn_painted_door_clicks') || '{}';
            const counts = JSON.parse(raw);
            counts[featureId] = (counts[featureId] || 0) + 1;
            localStorage.setItem('rpn_painted_door_clicks', JSON.stringify(counts));
        } catch (e) {}
    }

    function openPaintedDoor(featureId, sourceSurface = 'menu') {
        const item = PAINTED_DOOR_FEATURES[featureId] || PAINTED_DOOR_FEATURES.pro_early_bird;
        activeFeatureId = item.id;
        activeSource = sourceSurface;

        incrementLocalClick(item.id);
        const cohort = getCohortInfo();

        if (window.RPNAnalytics && typeof window.RPNAnalytics.track === 'function') {
            window.RPNAnalytics.track('painted_door_click', {
                feature_id: item.id,
                niche_hub: item.hub,
                source_surface: sourceSurface,
                seo_slug: getSeoSlug(),
                price_cohort: cohort.id,
                price_usd: cohort.price
            });
        }

        // Close any other open modal first
        document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));

        const modal = document.getElementById('paintedDoorModal');
        if (!modal) return;

        const badgeEl = document.getElementById('pdBadge');
        const titleEl = document.getElementById('pdTitle');
        const subtitleEl = document.getElementById('pdSubtitle');
        const bulletsEl = document.getElementById('pdBullets');
        const priceNoteEl = document.getElementById('pdPriceNote');
        const statusEl = document.getElementById('pdStatusMsg');
        const emailInput = document.getElementById('pdEmailInput');
        const submitBtn = document.getElementById('pdSubmitBtn');

        if (badgeEl) badgeEl.textContent = item.badge;
        if (titleEl) titleEl.textContent = item.title;
        if (subtitleEl) subtitleEl.textContent = item.subtitle;
        if (bulletsEl) {
            bulletsEl.innerHTML = item.bullets.map(b => `<li>${b}</li>`).join('');
        }
        if (priceNoteEl) {
            priceNoteEl.textContent = `Early-bird launch price locked at ${cohort.label} one-time (no spam, unsubscribe anytime).`;
        }
        if (statusEl) {
            statusEl.textContent = '';
            statusEl.className = 'pd-status-msg';
        }
        if (emailInput) emailInput.value = '';
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Reserve 50% Launch Discount';
        }

        modal.classList.add('active');
    }

    async function submitWaitlistEmail(rawEmail) {
        const email = (rawEmail || '').trim().toLowerCase();
        const statusEl = document.getElementById('pdStatusMsg');
        const submitBtn = document.getElementById('pdSubmitBtn');

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            if (statusEl) {
                statusEl.textContent = 'Please enter a valid email address.';
                statusEl.className = 'pd-status-msg is-error';
            }
            return { success: false, error: 'Invalid email' };
        }

        const item = PAINTED_DOOR_FEATURES[activeFeatureId] || PAINTED_DOOR_FEATURES.pro_early_bird;
        const cohort = getCohortInfo();
        const payload = {
            email,
            feature_id: item.id,
            niche_hub: item.hub,
            source_surface: activeSource,
            seo_slug: getSeoSlug(),
            price_cohort: cohort.id,
            price_usd: cohort.price,
            ts: new Date().toISOString(),
            ua: navigator.userAgent || ''
        };

        const storedRecord = { ...payload, synced: Boolean(WAITLIST_SHEET_WEBHOOK_URL) };
        try {
            const existing = JSON.parse(localStorage.getItem('rpn_waitlist_submissions') || '[]');
            existing.push(storedRecord);
            localStorage.setItem('rpn_waitlist_submissions', JSON.stringify(existing.slice(-20)));
        } catch (e) {}

        if (window.RPNAnalytics && typeof window.RPNAnalytics.track === 'function') {
            window.RPNAnalytics.track('painted_door_waitlist_submit', {
                feature_id: item.id,
                niche_hub: item.hub,
                source_surface: activeSource,
                seo_slug: getSeoSlug(),
                price_cohort: cohort.id,
                price_usd: cohort.price
            });
        }

        if (WAITLIST_SHEET_WEBHOOK_URL) {
            try {
                await sendToWebhook(payload);
            } catch (e) {
                // Keep UX positive — mark unsynced so next load retries automatically
                try {
                    const list = JSON.parse(localStorage.getItem('rpn_waitlist_submissions') || '[]');
                    for (let i = list.length - 1; i >= 0; i--) {
                        if (list[i] && list[i].email === payload.email && list[i].ts === payload.ts) {
                            list[i].synced = false;
                            break;
                        }
                    }
                    localStorage.setItem('rpn_waitlist_submissions', JSON.stringify(list));
                } catch (err) {}
            }
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Spot Reserved ✓';
        }
        if (statusEl) {
            statusEl.textContent = '✓ You\'re on the Founding Member list! Your vote has been counted.';
            statusEl.className = 'pd-status-msg is-success';
        }
        return { success: true, payload };
    }

    async function sendToWebhook(entry) {
        if (!WAITLIST_SHEET_WEBHOOK_URL) return false;
        await fetch(WAITLIST_SHEET_WEBHOOK_URL, {
            method: 'POST',
            mode: 'no-cors',
            keepalive: true,
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(entry)
        });
        return true;
    }

    async function flushUnsyncedWaitlist() {
        if (!WAITLIST_SHEET_WEBHOOK_URL) return;
        try {
            const raw = localStorage.getItem('rpn_waitlist_submissions');
            if (!raw) return;
            const list = JSON.parse(raw);
            if (!Array.isArray(list) || list.length === 0) return;
            const pending = list.filter(item => item && item.email && item.synced !== true).slice(-5);
            if (pending.length === 0) return;
            // Mark synced immediately before network call so concurrent tabs/reloads never duplicate rows
            list.forEach(item => {
                if (item && item.email) item.synced = true;
            });
            localStorage.setItem('rpn_waitlist_submissions', JSON.stringify(list.slice(-20)));
            for (const item of pending) {
                try {
                    await sendToWebhook(item);
                } catch (e) {}
            }
        } catch (e) {}
    }

    function bindEvents() {
        const form = document.getElementById('paintedDoorEmailForm');
        form?.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = document.getElementById('pdEmailInput');
            submitWaitlistEmail(input?.value || '');
        });

        document.addEventListener('click', (e) => {
            const trigger = e.target.closest('[data-painted-door]');
            if (!trigger) return;
            const featureId = trigger.dataset.paintedDoor;
            const surface = trigger.dataset.pdSurface || 'inline';
            openPaintedDoor(featureId, surface);
        });

        flushUnsyncedWaitlist();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindEvents);
    } else {
        bindEvents();
    }

    window.RPNSmokeTest = {
        features: PAINTED_DOOR_FEATURES,
        webhookUrl: WAITLIST_SHEET_WEBHOOK_URL,
        openPaintedDoor,
        submitWaitlistEmail
    };
})();
