/* ==========================================================
   gsap-effects.js — Pedagogical GSAP animations for the
   Titanic Workshop. Loaded AFTER enhancements.js.

   Animations included:
     1) Hero entrance choreography
     2) Module fade-up on scroll (ScrollTrigger)
     3) "Reveal the Truth" cinematic (Module 3) — scale-bounce
        + percentage counter + particle burst
     4) Module 6 story arc stage-by-stage reveal
     5) Module-completion pulse on the nav progress items
     6) Generic [data-counter] count-up utility

   All effects respect prefers-reduced-motion and no-op if GSAP
   fails to load from the CDN.
   ========================================================== */

(function () {
    'use strict';

    // -------- early exits --------
    const reduceMotion = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
        console.info('[gsap-effects] reduced-motion preferred — animations disabled');
        return;
    }

    // -------- wait for GSAP (CDN load may lag) --------
    function waitForGSAP(callback, attempts = 50) {
        if (window.gsap && window.ScrollTrigger) {
            window.gsap.registerPlugin(window.ScrollTrigger);
            callback();
        } else if (attempts > 0) {
            setTimeout(() => waitForGSAP(callback, attempts - 1), 80);
        } else {
            console.warn('[gsap-effects] GSAP did not load — animations disabled');
        }
    }

    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    ready(() => waitForGSAP(init));

    function init() {
        animateHero();
        animateModulesOnScroll();
        enhanceRevealTruth();
        animateStoryArc();
        watchModuleCompletion();
        attachDataCounters();
    }

    // ==========================================================
    // 1) HERO ENTRANCE
    // ==========================================================
    function animateHero() {
        const hero = document.querySelector('.hero');
        if (!hero) return;

        const h1 = hero.querySelector('h1');
        const h2 = hero.querySelector('h2');
        const duration = hero.querySelector('.duration');
        const btn = hero.querySelector('.btn-primary');

        // Set initial state synchronously so there's no flash
        gsap.set([h1, h2, duration, btn].filter(Boolean), { opacity: 0 });

        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        if (h1)       tl.fromTo(h1, { y: 30, opacity: 0 },       { y: 0, opacity: 1, duration: 0.9 });
        if (h2)       tl.fromTo(h2, { y: 20, opacity: 0 },       { y: 0, opacity: 1, duration: 0.7 }, '-=0.5');
        if (duration) tl.fromTo(duration, { opacity: 0 },        { opacity: 1, duration: 0.6 }, '-=0.4');
        if (btn)      tl.fromTo(btn, { y: 20, opacity: 0, scale: 0.9 },
                                     { y: 0, opacity: 1, scale: 1, duration: 0.7, ease: 'back.out(1.7)' }, '-=0.3');
    }

    // ==========================================================
    // 2) MODULE FADE-UP ON SCROLL
    // ==========================================================
    function animateModulesOnScroll() {
        const childSelectors = [
            '.module-header',
            '.story-context',
            '.myth-section > p',
            '.myth-card',
            '.data-explorer',
            '.formula-sandbox',
            '.excel-instructions',
            '.business-bridge',
            '.checkpoint',
            '.quiz-card',
            '.notes-card',
            '.dashboard-intro',
            '.story-framework',
            '.story-arc',
            '.final-insights',
            '.business-applications'
        ].join(',');

        document.querySelectorAll('.module').forEach((module) => {
            const children = module.querySelectorAll(childSelectors);
            if (!children.length) return;

            gsap.from(children, {
                scrollTrigger: {
                    trigger: module,
                    start: 'top 75%',
                    once: true
                },
                y: 30,
                opacity: 0,
                duration: 0.7,
                stagger: 0.09,
                ease: 'power2.out'
            });
        });
    }

    // ==========================================================
    // 3) REVEAL THE TRUTH — Module 3 myth busters
    // ==========================================================
    function enhanceRevealTruth() {
        // Wrap the existing window.revealAnswer if present, otherwise install ours.
        const original = window.revealAnswer;

        window.revealAnswer = function (mythNum) {
            const truthDiv = document.getElementById('truth' + mythNum);
            if (!truthDiv) {
                if (typeof original === 'function') return original(mythNum);
                return;
            }

            // If already revealed, do nothing
            if (truthDiv.dataset.revealed === '1') return;
            truthDiv.dataset.revealed = '1';

            // Make visible
            truthDiv.classList.remove('hidden');

            const statement = truthDiv.querySelector('.truth-statement');
            const insight   = truthDiv.querySelector('.truth-insight');

            gsap.set(truthDiv, { transformOrigin: 'center center' });
            gsap.fromTo(truthDiv,
                { scale: 0.6, opacity: 0, y: 20 },
                { scale: 1, opacity: 1, y: 0, duration: 0.6, ease: 'back.out(1.7)' }
            );

            // Animate statement & insight separately, count up any percentages
            if (statement) {
                gsap.set(statement, { opacity: 0, y: 10 });
                gsap.to(statement, {
                    opacity: 1,
                    y: 0,
                    duration: 0.5,
                    delay: 0.25,
                    ease: 'power2.out',
                    onStart: () => countUpPercentagesIn(statement)
                });
            }
            if (insight) {
                gsap.set(insight, { opacity: 0 });
                gsap.to(insight, { opacity: 1, duration: 0.5, delay: 0.65 });
            }

            // Particle burst centered on the truth box
            particleBurstAround(truthDiv);
        };
    }

    // Find every "NN%" and "NNx" pattern, replace with a span that counts up.
    function countUpPercentagesIn(el) {
        if (el.dataset.numAnimated === '1') return;
        el.dataset.numAnimated = '1';

        // Walk text nodes so we don't break inner HTML structure
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        const replacements = [];
        let node;
        while ((node = walker.nextNode())) {
            if (/\d+%/.test(node.nodeValue) || /\d+x/.test(node.nodeValue)) {
                replacements.push(node);
            }
        }

        replacements.forEach((textNode) => {
            const frag = document.createDocumentFragment();
            const parts = textNode.nodeValue.split(/(\d+%|\d+x)/g);
            parts.forEach((part) => {
                const m = part.match(/^(\d+)(%|x)$/);
                if (m) {
                    const span = document.createElement('span');
                    span.className = 'num-anim';
                    span.dataset.target = m[1];
                    span.dataset.suffix = m[2];
                    span.textContent = '0' + m[2];
                    frag.appendChild(span);
                } else if (part) {
                    frag.appendChild(document.createTextNode(part));
                }
            });
            textNode.parentNode.replaceChild(frag, textNode);
        });

        el.querySelectorAll('.num-anim').forEach((span) => {
            const target = parseInt(span.dataset.target, 10);
            const suffix = span.dataset.suffix || '';
            const obj = { v: 0 };
            gsap.to(obj, {
                v: target,
                duration: 1.2,
                ease: 'power2.out',
                onUpdate: () => {
                    span.textContent = Math.round(obj.v) + suffix;
                }
            });
        });
    }

    function particleBurstAround(el) {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const colors = ['#F18F01', '#14B8A6', '#4ade80', '#60A5FA'];
        const count = 22;

        for (let i = 0; i < count; i++) {
            const p = document.createElement('div');
            const size = 6 + Math.random() * 6;
            p.style.cssText = `
                position: fixed;
                left: ${cx}px;
                top: ${cy}px;
                width: ${size}px;
                height: ${size}px;
                background: ${colors[i % colors.length]};
                border-radius: 50%;
                pointer-events: none;
                z-index: 9999;
                transform: translate(-50%, -50%);
            `;
            document.body.appendChild(p);

            const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.4 - 0.2);
            const dist = 90 + Math.random() * 90;
            gsap.to(p, {
                x: Math.cos(angle) * dist,
                y: Math.sin(angle) * dist,
                opacity: 0,
                scale: 0.2,
                duration: 1.0 + Math.random() * 0.4,
                ease: 'power2.out',
                onComplete: () => p.remove()
            });
        }
    }

    // ==========================================================
    // 4) MODULE 6 STORY ARC — stage-by-stage reveal
    // ==========================================================
    function animateStoryArc() {
        const arc = document.querySelector('.story-arc');
        if (!arc) return;

        const stages = arc.querySelectorAll('.arc-stage');
        if (!stages.length) return;

        gsap.from(stages, {
            scrollTrigger: {
                trigger: arc,
                start: 'top 70%',
                once: true
            },
            y: 50,
            opacity: 0,
            scale: 0.85,
            duration: 0.75,
            stagger: 0.18,
            ease: 'back.out(1.5)'
        });
    }

    // ==========================================================
    // 5) MODULE COMPLETION PULSE on nav progress items
    // ==========================================================
    function watchModuleCompletion() {
        const items = document.querySelectorAll('.progress-item');
        if (!items.length) return;

        items.forEach((item) => {
            const observer = new MutationObserver((mutations) => {
                mutations.forEach((m) => {
                    if (m.attributeName === 'class' && item.classList.contains('completed')) {
                        if (item.dataset.celebrated === '1') return;
                        item.dataset.celebrated = '1';
                        celebrateNavItem(item);
                    }
                });
            });
            observer.observe(item, { attributes: true });
        });
    }

    function celebrateNavItem(item) {
        const icon = item.querySelector('.progress-icon') || item;

        gsap.fromTo(icon,
            { scale: 1 },
            { scale: 1.5, duration: 0.25, ease: 'back.out(2)', yoyo: true, repeat: 1 }
        );

        // Glow halo: a temporary element behind the icon
        const halo = document.createElement('span');
        halo.style.cssText = `
            position: absolute;
            inset: -6px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(20,184,166,0.6), transparent 70%);
            pointer-events: none;
            z-index: -1;
        `;
        item.style.position = item.style.position || 'relative';
        item.appendChild(halo);
        gsap.fromTo(halo,
            { scale: 0.5, opacity: 0.9 },
            { scale: 2.2, opacity: 0, duration: 0.9, ease: 'power2.out', onComplete: () => halo.remove() }
        );
    }

    // ==========================================================
    // 6) GENERIC [data-counter] UTILITY
    // ==========================================================
    function attachDataCounters() {
        document.querySelectorAll('[data-counter]').forEach((el) => {
            const target   = parseFloat(el.dataset.counter);
            if (isNaN(target)) return;
            const suffix   = el.dataset.counterSuffix || '';
            const prefix   = el.dataset.counterPrefix || '';
            const decimals = parseInt(el.dataset.counterDecimals || '0', 10);
            const duration = parseFloat(el.dataset.counterDuration || '1.5');

            const obj = { v: 0 };
            ScrollTrigger.create({
                trigger: el,
                start: 'top 85%',
                once: true,
                onEnter: () => {
                    gsap.to(obj, {
                        v: target,
                        duration: duration,
                        ease: 'power2.out',
                        onUpdate: () => {
                            el.textContent = prefix + obj.v.toFixed(decimals) + suffix;
                        }
                    });
                }
            });
        });
    }
})();
