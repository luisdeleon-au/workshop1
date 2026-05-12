<!-- Enhanced Scroll Navigation Widget Script -->

        document.addEventListener('DOMContentLoaded', function() {
            const scrollWidget = document.getElementById('scrollWidget');
            const scrollProgress = document.getElementById('scrollProgress');
            const scrollProgressBar = document.getElementById('scrollProgressBar');
            const scrollTopBtn = document.getElementById('scrollTop');
            const scrollBottomBtn = document.getElementById('scrollBottom');

            // Show widget with animation after page loads
            setTimeout(() => {
                scrollWidget.classList.add('fade-in');
                // Add pulse hint for first-time users (remove after 6 seconds)
                scrollWidget.classList.add('pulse-hint');
                setTimeout(() => {
                    scrollWidget.classList.remove('pulse-hint');
                }, 6000);
            }, 500);

            // Enhanced smooth scroll function with different easing options
            function smoothScrollTo(targetPosition, duration = 800, easing = 'easeInOutQuart') {
                const startPosition = window.pageYOffset;
                const distance = targetPosition - startPosition;
                let startTime = null;

                const easingFunctions = {
                    easeInOutQuart: (t, b, c, d) => {
                        t /= d / 2;
                        if (t < 1) return c / 2 * t * t * t * t + b;
                        t -= 2;
                        return -c / 2 * (t * t * t * t - 2) + b;
                    },
                    easeOutCubic: (t, b, c, d) => {
                        t /= d;
                        t--;
                        return c * (t * t * t + 1) + b;
                    }
                };

                function animation(currentTime) {
                    if (startTime === null) startTime = currentTime;
                    const timeElapsed = currentTime - startTime;
                    const run = easingFunctions[easing](timeElapsed, startPosition, distance, duration);
                    window.scrollTo(0, run);
                    if (timeElapsed < duration) requestAnimationFrame(animation);
                }

                requestAnimationFrame(animation);
            }

            // Calculate document height more accurately
            function getDocumentHeight() {
                return Math.max(
                    document.body.scrollHeight,
                    document.body.offsetHeight,
                    document.documentElement.clientHeight,
                    document.documentElement.scrollHeight,
                    document.documentElement.offsetHeight
                );
            }

            // Enhanced scroll to top with smooth animation
            scrollTopBtn.addEventListener('click', function(e) {
                e.preventDefault();
                smoothScrollTo(0, 600, 'easeOutCubic');
            });

            // Enhanced scroll to bottom
            scrollBottomBtn.addEventListener('click', function(e) {
                e.preventDefault();
                const documentHeight = getDocumentHeight();
                smoothScrollTo(documentHeight - window.innerHeight, 600, 'easeOutCubic');
            });

            // Enhanced scroll indicators with smoother updates
            function updateScrollIndicators() {
                const scrollTop = window.pageYOffset;
                const documentHeight = getDocumentHeight() - window.innerHeight;
                const scrollPercent = Math.min((scrollTop / documentHeight) * 100, 100);

                // Update progress bar with smoother animation
                scrollProgressBar.style.height = scrollPercent + '%';

                // Enhanced button state management
                const topThreshold = 100;
                const bottomThreshold = 100;

                // Update top button state
                if (scrollTop < topThreshold) {
                    scrollTopBtn.style.opacity = '0.4';
                    scrollTopBtn.style.cursor = 'default';
                    scrollTopBtn.style.pointerEvents = 'none';
                } else {
                    scrollTopBtn.style.opacity = '1';
                    scrollTopBtn.style.cursor = 'pointer';
                    scrollTopBtn.style.pointerEvents = 'auto';
                }

                // Update bottom button state
                if (scrollTop >= documentHeight - bottomThreshold) {
                    scrollBottomBtn.style.opacity = '0.4';
                    scrollBottomBtn.style.cursor = 'default';
                    scrollBottomBtn.style.pointerEvents = 'none';
                } else {
                    scrollBottomBtn.style.opacity = '1';
                    scrollBottomBtn.style.cursor = 'pointer';
                    scrollBottomBtn.style.pointerEvents = 'auto';
                }

                // Dynamic widget visibility based on scroll position
                if (scrollTop < 200) {
                    scrollWidget.style.opacity = '0.7';
                } else {
                    scrollWidget.style.opacity = '1';
                }
            }

            // Optimized scroll event handling with requestAnimationFrame
            let ticking = false;

            function handleScroll() {
                if (!ticking) {
                    requestAnimationFrame(() => {
                        updateScrollIndicators();
                        ticking = false;
                    });
                    ticking = true;
                }
            }

            // Enhanced event listeners
            window.addEventListener('scroll', handleScroll, { passive: true });

            // Enhanced keyboard shortcuts with multiple key combinations
            document.addEventListener('keydown', function(e) {
                // Prevent if user is typing in an input
                if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

                // Ctrl/Cmd + Up Arrow OR Home key = scroll to top
                if (((e.ctrlKey || e.metaKey) && e.key === 'ArrowUp') || e.key === 'Home') {
                    e.preventDefault();
                    smoothScrollTo(0, 600, 'easeOutCubic');
                }

                // Ctrl/Cmd + Down Arrow OR End key = scroll to bottom
                if (((e.ctrlKey || e.metaKey) && e.key === 'ArrowDown') || e.key === 'End') {
                    e.preventDefault();
                    const documentHeight = getDocumentHeight();
                    smoothScrollTo(documentHeight - window.innerHeight, 600, 'easeOutCubic');
                }
            });

            // Enhanced hover effects with better performance
            function addHoverEffects(button) {
                button.addEventListener('mouseenter', function() {
                    if (this.style.pointerEvents !== 'none') {
                        this.style.transform = 'scale(1.1)';
                    }
                });

                button.addEventListener('mouseleave', function() {
                    this.style.transform = 'scale(1)';
                });

                // Add focus styles for accessibility
                button.addEventListener('focus', function() {
                    this.style.outline = '2px solid rgba(255, 255, 255, 0.5)';
                    this.style.outlineOffset = '2px';
                });

                button.addEventListener('blur', function() {
                    this.style.outline = 'none';
                });
            }

            addHoverEffects(scrollTopBtn);
            addHoverEffects(scrollBottomBtn);

            // Initial call to set proper states
            updateScrollIndicators();

            // Handle window resize for responsive behavior
            window.addEventListener('resize', updateScrollIndicators, { passive: true });
        });
