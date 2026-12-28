/**
 * RPN Calculator Pro — Billing, Dodo Payments, Ed25519 Offline Licensing,
 * A/B Price Cohorts & GA4 Analytics Controller.
 *
 * Security notes:
 * - ZERO symmetric keygen / checksum logic is shipped in the browser.
 * - Offline tokens (RPN1.<payload_b64url>.<sig_b64url>) are verified with WebCrypto Ed25519
 *   against an embedded public key only. Private signing keys never leave Karl's machine/server.
 * - Online license keys are validated/activated against Dodo Payments' public no-auth endpoints
 *   (POST /licenses/activate and POST /licenses/validate).
 */

(function (global) {
    'use strict';

    const RPN_BILLING_CONFIG = {
        // Google Tag / GTM container already placed in <head> of HTML pages
        gtmContainerId: 'GTM-P4G2BSQW',
        // Optional standalone GA4 Measurement ID (e.g. 'G-XXXXXXXXXX') if not linked inside GTM
        gaMeasurementId: '',
        // Paste your Google AdSense Publisher ID once approved (e.g. 'ca-pub-XXXXXXXXXXXXXXXX')
        adsenseClientId: '',
        adsenseSlotDesktop: '',
        adsenseSlotMobile: '',
        adsenseSlotSeoContent: '',
        // Dodo Payments Merchant of Record (PH-friendly, $0/mo, built-in license keys)
        dodoMode: 'live', // 'test' | 'live'
        dodoCheckoutBase: 'https://checkout.dodopayments.com/buy',
        dodoTestCheckoutBase: 'https://test.checkout.dodopayments.com/buy',
        // Optional backup B2B/Desktop URL (e.g. Paddle)
        paddleBackupUrl: '',
        // Replace with output of: node scripts/issue-offline-license.js --generate-keypair
        offlinePublicKeyHex: '',
        // Impulse pricing A/B cohorts ($1.99 launch vs $2.99 vs $3.99 one-time)
        // Test-mode IDs are only used when ?dodo_test=1 is active (or dodoMode === 'test').
        priceCohorts: {
            A: { id: 'A', weight: 0.50, price: 1.99, label: '$1.99', badge: '$1.99 LAUNCH', compareAt: '$3.99', productId: '', testProductId: 'pdt_0Nv4fINgcnJBTwvULSWES' },
            B: { id: 'B', weight: 0.25, price: 2.99, label: '$2.99', badge: '$2.99 ONCE', compareAt: '$5.99', productId: '', testProductId: 'pdt_0Nv4fOxm6LZ5fg5OlpGuy' },
            C: { id: 'C', weight: 0.25, price: 3.99, label: '$3.99', badge: '$3.99 ONCE', compareAt: '$5.99', productId: '', testProductId: 'pdt_0Nv4fWnB0p46ruaHdMLcl' }
        }
    };

    const MAX_EVENTS_LOG = 200;

    function hasWindow() {
        return typeof window !== 'undefined';
    }

    function getSeoSlug() {
        if (hasWindow() && window.RPN_PAGE_PRESET && window.RPN_PAGE_PRESET.slug) {
            return String(window.RPN_PAGE_PRESET.slug);
        }
        return 'home';
    }

    function getNicheHub() {
        if (hasWindow() && window.RPN_PAGE_PRESET && window.RPN_PAGE_PRESET.hub) {
            return String(window.RPN_PAGE_PRESET.hub);
        }
        return 'core';
    }

    function safeGetStorage(key) {
        try {
            return hasWindow() && window.localStorage ? window.localStorage.getItem(key) : null;
        } catch (e) {
            return null;
        }
    }

    function safeSetStorage(key, val) {
        try {
            if (hasWindow() && window.localStorage) {
                window.localStorage.setItem(key, val);
            }
        } catch (e) {}
    }

    function safeRemoveStorage(key) {
        try {
            if (hasWindow() && window.localStorage) {
                window.localStorage.removeItem(key);
            }
        } catch (e) {}
    }

    /* ---------------- GA4 Analytics Helper ---------------- */
    const RPNAnalytics = {
        initialized: false,

        init() {
            if (!hasWindow() || this.initialized) return;
            this.initialized = true;
            window.dataLayer = window.dataLayer || [];
            window.__rpnEventLog = window.__rpnEventLog || [];
            if (typeof window.gtag !== 'function') {
                window.gtag = function gtag() {
                    window.dataLayer.push(arguments);
                };
            }

            if (typeof document !== 'undefined') {
                const hasExistingGtm = Boolean(document.querySelector('script[src*="googletagmanager.com/gtm.js"]'));
                const hasExistingGtag = Boolean(document.querySelector('script[src*="googletagmanager.com/gtag/js"]'));
                const gtmId = (RPN_BILLING_CONFIG.gtmContainerId || '').trim();
                const gaId = (RPN_BILLING_CONFIG.gaMeasurementId || '').trim();

                if (gaId && /^G-[A-Z0-9]+$/i.test(gaId)) {
                    if (!hasExistingGtag && !hasExistingGtm) {
                        const script = document.createElement('script');
                        script.async = true;
                        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
                        document.head.appendChild(script);
                        window.gtag('js', new Date());
                    }
                    window.gtag('config', gaId, { anonymize_ip: true });
                } else if (gtmId && /^GTM-[A-Z0-9]+$/i.test(gtmId) && !hasExistingGtm && !hasExistingGtag) {
                    const script = document.createElement('script');
                    script.async = true;
                    script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
                    document.head.appendChild(script);
                    window.gtag('js', new Date());
                }
            }
        },

        track(eventName, params = {}) {
            if (!hasWindow()) return;
            if (!this.initialized) this.init();
            const cohort = RPNBilling.getAssignedCohort();
            const payload = {
                seo_slug: getSeoSlug(),
                niche_hub: getNicheHub(),
                price_cohort: cohort.id,
                price_usd: cohort.price,
                ...params
            };
            window.__rpnEventLog = window.__rpnEventLog || [];
            window.__rpnEventLog.push({ event: eventName, params: payload, ts: Date.now() });
            if (window.__rpnEventLog.length > MAX_EVENTS_LOG) {
                window.__rpnEventLog.shift();
            }
            if (typeof window.gtag === 'function') {
                window.gtag('event', eventName, payload);
            }
        }
    };

    /* ---------------- Base64URL & Hex Helpers ---------------- */
    function hexToBytes(hex) {
        const clean = (hex || '').trim().toLowerCase();
        if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
            return null;
        }
        const bytes = new Uint8Array(clean.length / 2);
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
        }
        return bytes;
    }

    function base64UrlToBytes(b64url) {
        const norm = (b64url || '').replace(/-/g, '+').replace(/_/g, '/');
        const padded = norm + '==='.slice((norm.length + 3) % 4);
        const binary = (typeof atob === 'function')
            ? atob(padded)
            : Buffer.from(padded, 'base64').toString('binary');
        const out = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
        return out;
    }

    function bytesToUtf8(bytes) {
        if (typeof TextDecoder !== 'undefined') {
            return new TextDecoder().decode(bytes);
        }
        return Buffer.from(bytes).toString('utf8');
    }

    function getSubtleCrypto() {
        if (typeof crypto !== 'undefined' && crypto && crypto.subtle) {
            return crypto.subtle;
        }
        if (typeof require === 'function') {
            try {
                return require('crypto').webcrypto.subtle;
            } catch (e) {}
        }
        return null;
    }

    /* ---------------- Ed25519 Offline Token Verification ---------------- */
    async function verifyEd25519Token(rawToken, publicKeyHexOverride = null) {
        if (!rawToken || typeof rawToken !== 'string') {
            return { valid: false, reason: 'Empty token' };
        }
        const trimmed = rawToken.trim();
        const parts = trimmed.split('.');
        if (parts.length !== 3 || parts[0] !== 'RPN1') {
            return { valid: false, reason: 'Invalid token format (expected RPN1.<payload>.<signature>)' };
        }

        const pubHex = publicKeyHexOverride
            || (hasWindow() && window.RPN_PUBLIC_KEY_HEX)
            || RPN_BILLING_CONFIG.offlinePublicKeyHex;
        const pubBytes = hexToBytes(pubHex);
        if (!pubBytes || pubBytes.length !== 32) {
            return { valid: false, reason: 'Offline public key is not configured' };
        }

        const subtle = getSubtleCrypto();
        if (!subtle) {
            return { valid: false, reason: 'WebCrypto unavailable in this browser' };
        }

        try {
            const payloadBytes = base64UrlToBytes(parts[1]);
            const sigBytes = base64UrlToBytes(parts[2]);
            if (sigBytes.length !== 64) {
                return { valid: false, reason: 'Invalid signature length' };
            }
            const cryptoKey = await subtle.importKey(
                'raw',
                pubBytes,
                { name: 'Ed25519' },
                false,
                ['verify']
            );
            const ok = await subtle.verify('Ed25519', cryptoKey, sigBytes, payloadBytes);
            if (!ok) {
                return { valid: false, reason: 'Invalid cryptographic signature' };
            }

            const payload = JSON.parse(bytesToUtf8(payloadBytes));
            if (!payload || payload.app !== 'rpncalc-pro') {
                return { valid: false, reason: 'Token is not valid for this application' };
            }
            if (payload.exp && Date.now() > Number(payload.exp)) {
                return { valid: false, reason: 'License token has expired' };
            }
            return { valid: true, payload, method: 'ed25519_offline' };
        } catch (err) {
            return { valid: false, reason: 'Token verification failed' };
        }
    }

    function isDodoTestSession() {
        if (RPN_BILLING_CONFIG.dodoMode === 'test') return true;
        if (!hasWindow()) return false;
        try {
            const param = new URLSearchParams(window.location.search).get('dodo_test');
            if (param === '1') {
                if (window.sessionStorage) window.sessionStorage.setItem('rpn_dodo_test', '1');
                return true;
            }
            if (param === '0') {
                if (window.sessionStorage) window.sessionStorage.removeItem('rpn_dodo_test');
                return false;
            }
            return Boolean(window.sessionStorage && window.sessionStorage.getItem('rpn_dodo_test') === '1');
        } catch (e) {
            return false;
        }
    }

    function getDodoApiHost() {
        return isDodoTestSession()
            ? 'https://test.dodopayments.com'
            : 'https://live.dodopayments.com';
    }

    function getDodoCheckoutBase() {
        return isDodoTestSession()
            ? (RPN_BILLING_CONFIG.dodoTestCheckoutBase || 'https://test.checkout.dodopayments.com/buy')
            : RPN_BILLING_CONFIG.dodoCheckoutBase;
    }

    function persistUnlockState({ key, instanceId = null, method = 'dodo', tier = 'pro' }) {
        safeSetStorage('rpn_pro_unlocked', '1');
        safeSetStorage('rpn_pro_key', key || method);
        safeSetStorage('rpn_pro_meta', JSON.stringify({
            unlocked: true,
            method,
            tier,
            instanceId,
            activatedAt: Date.now()
        }));
    }

    /* ---------------- Unified Billing Controller ---------------- */
    const RPNBilling = {
        config: RPN_BILLING_CONFIG,
        _unlockCallback: null,

        onUnlock(cb) {
            this._unlockCallback = typeof cb === 'function' ? cb : null;
        },

        isPro() {
            return safeGetStorage('rpn_pro_unlocked') === '1';
        },

        getAssignedCohort(randOverride = null) {
            const cohorts = RPN_BILLING_CONFIG.priceCohorts;
            if (hasWindow()) {
                try {
                    const urlCohort = new URLSearchParams(window.location.search).get('price_cohort');
                    if (urlCohort && cohorts[urlCohort.toUpperCase()]) {
                        const key = urlCohort.toUpperCase();
                        safeSetStorage('rpn_price_cohort', key);
                        return cohorts[key];
                    }
                } catch (e) {}
            }
            const saved = safeGetStorage('rpn_price_cohort');
            if (saved && cohorts[saved]) {
                return cohorts[saved];
            }
            const r = (typeof randOverride === 'number') ? randOverride : Math.random();
            let pick = 'A';
            let acc = 0;
            for (const id of Object.keys(cohorts)) {
                acc += cohorts[id].weight;
                if (r < acc) {
                    pick = id;
                    break;
                }
            }
            safeSetStorage('rpn_price_cohort', pick);
            return cohorts[pick];
        },

        verifyEd25519Token,

        async activateLicenseKey(rawKey, opts = {}) {
            const key = (rawKey || '').trim();
            if (!key) {
                return { success: false, error: 'Please enter a license key or RPN1 token.' };
            }

            // Explicitly reject legacy forgeable symmetric RPNPRO-XXXX-XXXX-CCCC keys
            if (/^RPNPRO-/i.test(key)) {
                return {
                    success: false,
                    error: 'Legacy key format is no longer supported. Use your Dodo license key or RPN1 token.'
                };
            }

            // 1. Offline cryptographically signed Ed25519 token
            if (key.startsWith('RPN1.')) {
                const res = await verifyEd25519Token(key, opts.publicKeyHex || null);
                if (!res.valid) {
                    return { success: false, error: res.reason || 'Invalid RPN1 license token.' };
                }
                persistUnlockState({ key, method: 'ed25519_offline', tier: res.payload.tier || 'pro' });
                RPNAnalytics.track('purchase_activated', { method: 'ed25519_offline' });
                if (this._unlockCallback) this._unlockCallback('ed25519_offline');
                return { success: true, method: 'ed25519_offline' };
            }

            // 2. Dodo Payments public no-auth license activation/validation
            if (key.length < 8) {
                return { success: false, error: 'Invalid license key format.' };
            }

            const host = getDodoApiHost();
            const deviceName = opts.deviceName || (hasWindow() ? `RPN Calc Web (${window.location.hostname || 'local'})` : 'RPN Calc');
            try {
                let res = await fetch(`${host}/licenses/activate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ license_key: key, name: deviceName })
                });

                let data = null;
                try {
                    data = await res.json();
                } catch (e) {
                    data = null;
                }

                if (res.ok && data && (data.id || data.license_key_instance_id || data.valid === true)) {
                    const instanceId = data.id || data.license_key_instance_id || null;
                    persistUnlockState({ key, instanceId, method: 'dodo_license' });
                    RPNAnalytics.track('purchase_activated', { method: 'dodo_license' });
                    if (this._unlockCallback) this._unlockCallback('dodo_license');
                    return { success: true, method: 'dodo_license', instanceId };
                }

                // Fallback: validate endpoint in case key is already active with no activation limit
                const valRes = await fetch(`${host}/licenses/validate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ license_key: key })
                });
                let valData = null;
                try {
                    valData = await valRes.json();
                } catch (e) {
                    valData = null;
                }

                if (valRes.ok && valData && valData.valid === true) {
                    persistUnlockState({ key, method: 'dodo_validate' });
                    RPNAnalytics.track('purchase_activated', { method: 'dodo_validate' });
                    if (this._unlockCallback) this._unlockCallback('dodo_validate');
                    return { success: true, method: 'dodo_validate' };
                }

                const serverMsg = (data && (data.message || data.error)) || (valData && (valData.message || valData.error));
                return { success: false, error: serverMsg || 'License key could not be verified. Check your key and try again.' };
            } catch (err) {
                return { success: false, error: 'Network error while verifying license key. Please try again online.' };
            }
        },

        async checkUrlActivation() {
            if (!hasWindow()) return false;
            try {
                // Persist ?dodo_test=1 into sessionStorage before stripping return params
                isDodoTestSession();
                const url = new URL(window.location.href);
                const queryKey = url.searchParams.get('license_key');
                const firstQueryKey = queryKey ? queryKey.split(',')[0].trim() : null;
                const hash = url.hash || '';
                const unlockToken = hash.startsWith('#unlock=') ? decodeURIComponent(hash.slice(8)) : null;
                const candidate = unlockToken || firstQueryKey;
                if (!candidate) return false;

                const result = await this.activateLicenseKey(candidate);
                ['license_key', 'payment_id', 'subscription_id', 'status', 'email', 'dodo_test'].forEach((param) => {
                    url.searchParams.delete(param);
                });
                if (unlockToken) url.hash = '';
                window.history.replaceState(null, '', url.pathname + url.search + url.hash);
                return result.success;
            } catch (e) {
                return false;
            }
        },

        getCheckoutUrl(source = 'pro_modal') {
            const cohort = this.getAssignedCohort();
            if (!cohort) return '';
            const testSession = isDodoTestSession();
            const activeProductId = testSession
                ? (cohort.testProductId || cohort.productId)
                : cohort.productId;
            if (!activeProductId) return '';
            const baseReturnUrl = hasWindow() ? `${window.location.origin}${window.location.pathname}` : '';
            const returnUrl = (testSession && baseReturnUrl) ? `${baseReturnUrl}?dodo_test=1` : baseReturnUrl;
            const params = new URLSearchParams({
                quantity: '1',
                singlePage: 'true',
                redirect_url: returnUrl,
                metadata_cohort: cohort.id,
                metadata_slug: getSeoSlug(),
                metadata_source: source
            });
            return `${getDodoCheckoutBase()}/${encodeURIComponent(activeProductId)}?${params.toString()}`;
        },

        startWebCheckout({ source = 'pro_modal' } = {}) {
            const cohort = this.getAssignedCohort();
            RPNAnalytics.track('checkout_click', {
                source,
                price_cohort: cohort.id,
                price_usd: cohort.price
            });

            const checkoutUrl = this.getCheckoutUrl(source);
            if (checkoutUrl) {
                if (hasWindow()) window.location.href = checkoutUrl;
                return { started: true, mode: 'dodo_redirect', url: checkoutUrl };
            }

            // Pre-KYC Stage-0 smoke test fallback: zero dead links, capture Founding Member lead!
            if (hasWindow() && window.RPNSmokeTest && typeof window.RPNSmokeTest.openPaintedDoor === 'function') {
                window.RPNSmokeTest.openPaintedDoor('pro_early_bird', source);
                return { started: true, mode: 'waitlist_modal' };
            }
            return { started: false, mode: 'unconfigured' };
        },

        mountAdSlots() {
            if (!hasWindow() || typeof document === 'undefined') return;
            const isNative = document.body.classList.contains('is-native-app');
            if (this.isPro() || isNative) return;

            const clientId = (RPN_BILLING_CONFIG.adsenseClientId || '').trim();
            if (!clientId || !/^ca-pub-\d+$/.test(clientId)) return;

            if (!document.querySelector('script[data-rpn-adsense]')) {
                const s = document.createElement('script');
                s.async = true;
                s.crossOrigin = 'anonymous';
                s.dataset.rpnAdsense = '1';
                s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
                document.head.appendChild(s);
            }

            const slotMap = {
                desktopFreeAdBanner: RPN_BILLING_CONFIG.adsenseSlotDesktop,
                mobileFreeAdStrip: RPN_BILLING_CONFIG.adsenseSlotMobile,
                seoContentAdSlot: RPN_BILLING_CONFIG.adsenseSlotSeoContent
            };

            Object.entries(slotMap).forEach(([elId, slotId]) => {
                if (!slotId) return;
                const container = document.getElementById(elId);
                if (!container || container.dataset.adMounted === '1') return;
                container.dataset.adMounted = '1';
                container.innerHTML = '';
                const ins = document.createElement('ins');
                ins.className = 'adsbygoogle';
                ins.style.display = 'block';
                ins.dataset.adClient = clientId;
                ins.dataset.adSlot = slotId;
                ins.dataset.adFormat = 'horizontal';
                ins.dataset.fullWidthResponsive = 'true';
                container.appendChild(ins);
                try {
                    (window.adsbygoogle = window.adsbygoogle || []).push({});
                } catch (e) {}
            });
        },

        isTestSession: isDodoTestSession,

        resetForTest() {
            safeRemoveStorage('rpn_pro_unlocked');
            safeRemoveStorage('rpn_pro_key');
            safeRemoveStorage('rpn_pro_meta');
        }
    };

    if (hasWindow()) {
        window.RPN_BILLING_CONFIG = RPN_BILLING_CONFIG;
        window.RPNAnalytics = RPNAnalytics;
        window.RPNBilling = RPNBilling;
        RPNAnalytics.init();
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            RPN_BILLING_CONFIG,
            RPNAnalytics,
            RPNBilling,
            verifyEd25519Token
        };
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
