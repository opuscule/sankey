// Mobile view: the one-screen-at-a-time carousel built from the
// <template data-view-variant="mobile"> markup in index.html. Loaded only in
// the mobile view (see the <head> loader); main.js calls MobileSite.init()
// from loadAndRender() once the data is in, passing what this file needs:
//
//   siteCopy          copy lookup (view.js)
//   chapter1          { narrative(svg), explore(svg, { onSelect }) }: Chapter 1's
//                     charts, drawn by main.js (render, renderExploreChart)
//   portfolioFinale   (svg) -> { draw(t) }: Chapter 2's finale chart
//                     (renderThemesSankey in main.js)
//   themesModel       buildThemesModel(initData): themes -> companies
//   impacts           Chapter 3: { ready, walkCompany, walk(svg), explore(svg,
//                     { company }) } -- the Fervo walk's chart and the company
//                     explorer's (renderImpactsWalkChart and
//                     renderImpactsExploreChart in main.js); both carve once
//                     `ready` (avoided.json + node_details.json) resolves
//
// Page movement belongs to mobile-sections.js; this file fills content,
// mirrors slide state onto sections for CSS, and drives the chapter bar.
(function () {
	// Theme slug -> the colour its company list and blurb highlight use.
	const THEME_COLOR_VARS = {
		Materials: "--color-sector",
		Energy: "--color-fuel",
		Electrification: "--color-final-energy"
	};

	function fillThemes(themesModel) {
		const chips = document.querySelector("[data-m-chips]");
		if (chips) {
			chips.innerHTML = "";
			themesModel.forEach((theme) => {
				const group = document.createElement("div");
				group.className = "m-chips__group";
				group.dataset.theme = theme.slug;
				group.style.setProperty("--m-theme-color", `var(${THEME_COLOR_VARS[theme.slug] || "--color-white"})`);
				theme.companies.forEach((company) => {
					const name = document.createElement("span");
					name.className = "m-chips__name";
					name.textContent = company.label;
					group.append(name);
				});
				chips.append(group);
			});
		}

		document.querySelectorAll("[data-m-theme-blurb]").forEach((el) => {
			const theme = themesModel.find((entry) => entry.slug === el.dataset.mThemeBlurb);
			el.innerHTML = theme ? theme.blurb : "";
			el.style.setProperty("--m-theme-color", `var(${THEME_COLOR_VARS[el.dataset.mThemeBlurb] || "--color-white"})`);
		});
	}

	// A split slide's data-top-state / data-placeholder describe what the
	// top part shows while that slide is active. Mirror them onto the
	// section (for CSS) and the visual (for the placeholder caption).
	function syncSlideState(swiper) {
		const section = swiper.el.closest(".m-section");
		const slide = swiper.slides[swiper.activeIndex];
		if (!section || !slide) {
			return;
		}
		section.dataset.activeSlide = String(swiper.activeIndex);
		if (slide.dataset.topState) {
			section.dataset.topState = slide.dataset.topState;
		}
		const visual = section.querySelector(".m-visual");
		if (visual) {
			visual.dataset.placeholder = slide.dataset.placeholder || "";
		}
		const exploreStage = section.querySelector("[data-m-explore-stage]");
		if (exploreStage) {
			const isPreview = swiper.activeIndex === 0;
			const previewSlide = swiper.slides[0];
			const ctaSlide = section.querySelector("[data-m-explore-cta-slide]");
			const isCta = Boolean(ctaSlide && swiper.slides[swiper.activeIndex] === ctaSlide);
			const focusWasInPreview = !isPreview && previewSlide?.contains(document.activeElement);
			const focusWasInStage = isPreview && exploreStage.contains(document.activeElement);
			const focusWasInCta = !isCta && ctaSlide?.contains(document.activeElement);
			exploreStage.inert = isPreview;
			if (previewSlide) {
				previewSlide.inert = !isPreview;
			}
			if (ctaSlide) {
				ctaSlide.inert = !isCta;
			}
			if (focusWasInCta) {
				if (isPreview) {
					previewSlide?.querySelector("[data-m-explore-next]")?.focus({ preventScroll: true });
				} else {
					exploreStage.focus({ preventScroll: true });
				}
			} else if (focusWasInPreview) {
				exploreStage.focus({ preventScroll: true });
			} else if (focusWasInStage) {
				previewSlide?.querySelector("[data-m-explore-next]")?.focus({ preventScroll: true });
			}
		}
	}

	// Calls `rebuild` (debounced) when `el` changes size -- rotation, or iOS's
	// toolbar resizing the 100dvh sections. Charts are laid out in px.
	function onResize(el, rebuild) {
		let last = el.getBoundingClientRect();
		let timer = null;
		new ResizeObserver(() => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				const box = el.getBoundingClientRect();
				if (Math.abs(box.width - last.width) < 1 && Math.abs(box.height - last.height) < 1) {
					return;
				}
				last = box;
				rebuild();
			}, 150);
		}).observe(el);
	}

	const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

	// --- Chapter 1 narrative (pages 07-13)
	//
	// The chart is desktop's scroll choreography (render() in main.js). Each
	// slide names the point on its scene timeline it rests at
	// (data-m-progress); changing slide plays the timeline from one point to
	// the next, so the photo strips fan out, the bars stack and peel into the
	// Sankey exactly as they do on desktop.

	function setupNarrative(build) {
		const svg = document.querySelector("[data-m-narrative]");
		if (!svg || !build) {
			return null;
		}
		let chart = build(svg);
		const clock = { p: 0 };
		let tween = null;

		// `enter` is the slide's own timing ({ duration, delay, ease }), used
		// when it is reached going forward.
		function go(target, animate, enter = {}) {
			tween?.kill();
			if (!animate || reduceMotion || !window.gsap) {
				clock.p = target;
				chart.draw(target);
				return;
			}
			// Longer stretches of timeline (the peel into the Sankey) get more time.
			const duration = enter.duration ?? Math.min(2.2, 0.6 + Math.abs(target - clock.p) * 4);
			tween = gsap.to(clock, {
				p: target,
				duration,
				delay: enter.delay ?? 0,
				ease: enter.ease ?? "sine.inOut",
				onUpdate: () => chart.draw(clock.p)
			});
		}

		function slideTiming(slide) {
			const data = slide?.dataset || {};
			return {
				duration: data.mDuration ? Number(data.mDuration) : undefined,
				delay: data.mDelay ? Number(data.mDelay) : undefined,
				ease: data.mEase
			};
		}

		onResize(svg.parentElement, () => {
			chart = build(svg);
			chart.draw(clock.p);
		});

		const section = svg.closest(".m-section");
		let currentSwiper = null;
		let firstEntryPending = true;
		let entryTimer = null;
		// Chapter jumps can scroll past this section without stopping on it.
		// Wait until the page settles here before playing the first entrance.
		function scheduleFirstEntry() {
			clearTimeout(entryTimer);
			entryTimer = setTimeout(() => {
				if (Math.abs(section.getBoundingClientRect().top) > 2) {
					return;
				}
				window.removeEventListener("scroll", scheduleFirstEntry);
				window.removeEventListener("resize", scheduleFirstEntry);
				firstEntryPending = false;
				if (currentSwiper?.activeIndex === 0) {
					const slide = currentSwiper.slides[0];
					go(Number(slide?.dataset.mProgress) || 0, true, slideTiming(slide));
				}
			}, 150);
		}
		window.addEventListener("scroll", scheduleFirstEntry, { passive: true });
		window.addEventListener("resize", scheduleFirstEntry);
		scheduleFirstEntry();

		return {
			owns: (swiper) => swiper.el.closest(".m-section") === section,
			// A jump of more than one slide (a chapter link rewinding the
			// section) lands without playing everything in between.
			show(swiper, animate) {
				currentSwiper = swiper;
				const slide = swiper.slides[swiper.activeIndex];
				if (firstEntryPending && !animate && swiper.activeIndex === 0) {
					go(0, false);
					return;
				}
				const step = swiper.activeIndex - (swiper.previousIndex ?? swiper.activeIndex);
				// data-m-duration / -delay / -ease time a slide's own entrance;
				// stepping back onto it plays the default reverse.
				go(Number(slide?.dataset.mProgress) || 0, animate && Math.abs(step) <= 1,
					step === 1 ? slideTiming(slide) : {});
			}
		};
	}

	// --- Chapter 2 finale chart (page 30)
	//
	// Desktop's themes finale: every company lights its full chain in turn and
	// the links spider-web out from it. It plays from the start each time the
	// page comes on screen; the chips page before it simply fades it out.

	const FINALE_DURATION = 3;

	function setupPortfolioFinale(build) {
		const svg = document.querySelector("[data-m-finale]");
		if (!svg || !build) {
			return null;
		}
		let chart = build(svg);
		const clock = { t: 0 };
		let currentState = "chips";
		let tween = null;

		function goFinale(target, animate) {
			tween?.kill();
			if (!animate || reduceMotion || !window.gsap) {
				clock.t = target;
				chart?.draw(target);
				return;
			}
			clock.t = 0;
			chart?.draw(0);
			tween = gsap.to(clock, { t: target, duration: FINALE_DURATION, ease: "none", onUpdate: () => chart?.draw(clock.t) });
		}

		function apply(topState, animate) {
			currentState = topState || "chips";
			if (currentState === "sankey") {
				goFinale(1, animate);
				return;
			}
			tween?.kill();
			clock.t = 0;
			chart?.showTheme?.(currentState);
		}

		onResize(svg.parentElement, () => {
			chart = build(svg);
			if (currentState === "sankey") {
				chart?.draw(clock.t);
			} else {
				chart?.showTheme?.(currentState);
			}
		});

		const section = svg.closest(".m-section");
		return {
			owns: (swiper) => swiper.el.closest(".m-section") === section,
			show(swiper, animate) {
				const slide = swiper.slides[swiper.activeIndex];
				const jump = Math.abs(swiper.activeIndex - (swiper.previousIndex ?? swiper.activeIndex)) > 1;
				apply(slide?.dataset.topState, animate && !jump);
			}
		};
	}

	// --- Explore mode (pages 15-21, 38-41)
	//
	// A Sankey wider than the screen: three lenses at a time on a phone (more
	// on a wide screen -- the chart says how many: lensesOnScreen), panned by
	// swiping sideways or with the lens navigator above it. "node list" /
	// "company list", "details" and "about" open drawers, and while one is
	// open the page can't be swiped.

	const LENS_COUNT = 7;

	// The pan and the lens navigator. `getChart()` is the chart on screen now
	// (both explorers rebuild theirs): { width, columnGap, lensesOnScreen, stages }.
	function setupPan(root, getChart) {
		const svg = root.querySelector("[data-m-explore-chart]");
		const viewport = svg.parentElement;
		let windowStart = 0; // first of the lenses on screen

		const onScreen = () => getChart().lensesOnScreen || 3;
		const lastWindow = () => LENS_COUNT - onScreen();

		function apply(animate) {
			const chart = getChart();
			// A rebuild at another width can show more lenses at once.
			windowStart = Math.min(windowStart, lastWindow());
			const maxOffset = Math.max(0, chart.width - viewport.clientWidth);
			const offset = Math.min(windowStart * chart.columnGap, maxOffset);
			svg.style.transition = animate && !reduceMotion ? "" : "none";
			svg.style.transform = `translateX(${-offset}px)`;
			nav.root.style.setProperty("--m-window", String(windowStart));
			nav.prev.hidden = windowStart === 0;
			nav.next.hidden = windowStart === lastWindow();
			nav.root.style.setProperty("--m-lenses-on-screen", String(onScreen()));
			nav.lenses.forEach((lens, i) => {
				lens.classList.toggle("is-on-screen", i >= windowStart && i < windowStart + onScreen());
			});
		}

		function setWindow(start, animate = true) {
			const next = Math.max(0, Math.min(lastWindow(), start));
			if (next !== windowStart) {
				windowStart = next;
				apply(animate);
			}
		}

		// --- lens navigator: seven swatches, a frame around the three on screen

		const nav = (() => {
			const navRoot = root.querySelector("[data-m-lensnav]");
			navRoot.innerHTML = "";
			const track = document.createElement("div");
			track.className = "m-lensnav__track";
			const lenses = getChart().stages.map((entry) => {
				const lens = document.createElement("button");
				lens.type = "button";
				lens.className = "m-lensnav__lens";
				lens.style.setProperty("--m-lens-color", `var(${entry.colorVar})`);
				lens.setAttribute("aria-label", siteCopy("mobile.explore.showLens", { lens: entry.label }));
				lens.addEventListener("click", () => {
					// Already on screen: stay put. Otherwise bring it to the near edge.
					const i = entry.stage - 1;
					if (i < windowStart) {
						setWindow(i);
					} else if (i >= windowStart + onScreen()) {
						setWindow(i - onScreen() + 1);
					}
				});
				track.append(lens);
				return lens;
			});
			const frame = document.createElement("div");
			frame.className = "m-lensnav__frame";
			const arrow = (dir, label) => {
				const button = document.createElement("button");
				button.type = "button";
				button.className = `m-lensnav__arrow m-lensnav__arrow--${dir}`;
				button.setAttribute("aria-label", siteCopy(label));
				button.addEventListener("click", () => setWindow(windowStart + (dir === "next" ? 1 : -1)));
				frame.append(button);
				return button;
			};
			const prev = arrow("prev", "mobile.explore.prevLenses");
			const next = arrow("next", "mobile.explore.nextLenses");
			track.append(frame);
			navRoot.append(track);
			return { root: navRoot, lenses, prev, next };
		})();

		// --- sideways swipes and trackpad scrolls pan the chart. Vertical
		// movement stays with the page (Swiper ignores horizontal drags).

		let touchStart = null;
		viewport.addEventListener("touchstart", (event) => {
			const touch = event.touches[0];
			touchStart = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
		}, { passive: true });
		viewport.addEventListener("touchend", (event) => {
			if (!touchStart) {
				return;
			}
			const touch = event.changedTouches[0];
			const dx = touch.clientX - touchStart.x;
			const dy = touch.clientY - touchStart.y;
			touchStart = null;
			if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
				setWindow(windowStart + (dx < 0 ? 1 : -1));
			}
		}, { passive: true });

		let wheelX = 0;
		let wheelQuietUntil = 0;
		viewport.addEventListener("wheel", (event) => {
			if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
				return;
			}
			// One step per gesture: momentum after a step is ignored.
			if (event.timeStamp < wheelQuietUntil) {
				wheelQuietUntil = event.timeStamp + 200;
				return;
			}
			wheelX += event.deltaX;
			if (Math.abs(wheelX) > 60) {
				setWindow(windowStart + Math.sign(wheelX));
				wheelX = 0;
				wheelQuietUntil = event.timeStamp + 200;
			}
		}, { passive: true });

		apply(false);

		return {
			viewport,
			apply,
			setWindow,
			windowStart: () => windowStart
		};
	}

	// The drawers and their toggles. `onOpen(name)` fills a drawer as it opens.
	function setupDrawers(root, mobileSections, onOpen) {
		const toggles = Object.fromEntries(
			[...root.querySelectorAll("[data-m-drawer-toggle]")].map((el) => [el.dataset.mDrawerToggle, el])
		);
		const drawers = Object.fromEntries(
			[...root.querySelectorAll("[data-m-drawer]")].map((el) => [el.dataset.mDrawer, el])
		);
		let openDrawer = null;

		function set(name) {
			openDrawer = name;
			Object.entries(drawers).forEach(([key, el]) => {
				el.hidden = key !== name;
			});
			Object.entries(toggles).forEach(([key, el]) => {
				el.classList.toggle("is-open", key === name);
				el.setAttribute("aria-expanded", String(key === name));
			});
			root.classList.toggle("has-drawer", Boolean(name));
			if (name) {
				onOpen?.(name);
				drawers[name].querySelector("[data-sections-lock-scroll]")?.scrollTo?.(0, 0);
				drawers[name].scrollTo?.(0, 0);
			}
			mobileSections.setLocked(Boolean(name));
		}

		Object.entries(toggles).forEach(([key, el]) => {
			el.addEventListener("click", () => set(openDrawer === key ? null : key));
		});
		root.querySelectorAll("[data-m-drawer-close]").forEach((close) => {
			close.setAttribute("aria-label", siteCopy("mobile.explore.close"));
			close.addEventListener("click", () => set(null));
		});

		return {
			toggles,
			set,
			open: () => openDrawer
		};
	}

	// --- Chapter 1 explore mode (pages 15-21)
	//
	// Every node of the global Sankey. Tapping a node isolates its chain and
	// fills the info bar; the node list picks one by lens.

	function setupExplore(build, mobileSections) {
		const root = document.querySelector('[data-m-explore="nodes"]');
		const svg = root?.querySelector("[data-m-explore-chart]");
		if (!svg || !build) {
			return null;
		}
		const wideMedia = matchMedia("(min-width: 901px) and (min-aspect-ratio: 1/1)");
		const infoEl = root.querySelector("[data-m-info]");
		const nodeList = root.querySelector("[data-m-nodelist]");
		const deskPrompt = root.querySelector("[data-m-nodes-prompt]");
		const deskPanel = root.querySelector("[data-m-nodes-panel]");

		let selection = null; // what onSelect last reported
		let openStage = null; // the node list's expanded stage

		let chart = build(svg, { onSelect });
		const pan = setupPan(root, () => chart);
		const drawers = setupDrawers(root, mobileSections, (name) => {
			if (name === "nodes") {
				openStage = selection ? selection.stage : pan.windowStart() + 1;
				fillNodeList();
			}
		});

		// Brings a stage on screen, in the middle column where there is one.
		function showStage(stage) {
			pan.setWindow(stage - 2);
		}

		// --- selection: the info bar, desktop sidebar panel, and the details drawer

		function fillTitle(el, info) {
			el.innerHTML = "";
			const stage = document.createElement("span");
			stage.textContent = `${info.stageLabel} / `;
			const name = document.createElement("strong");
			name.textContent = info.name;
			el.append(stage, name);
		}

		function onSelect(info) {
			selection = info;
			root.classList.toggle("has-selection", Boolean(info));
			root.style.setProperty("--m-stage-color", info ? `var(${info.stageVar})` : "var(--color-white)");
			infoEl.hidden = !info;
			if (deskPanel) {
				deskPanel.classList.toggle("is-visible", Boolean(info));
			}
			if (deskPrompt) {
				deskPrompt.setAttribute("aria-hidden", String(Boolean(info)));
			}
			drawers.toggles.details.hidden = !info;
			if (!info) {
				if (drawers.open() === "details") {
					drawers.set(null);
				}
				return;
			}
			root.querySelectorAll("[data-m-title]").forEach((el) => fillTitle(el, info));
			root.querySelectorAll("[data-m-value]").forEach((el) => {
				el.textContent = info.throughputText;
			});
			root.querySelectorAll("[data-m-desk-value]").forEach((el) => {
				el.textContent = info.desktopThroughputText;
			});
			root.querySelectorAll("[data-m-share]").forEach((el) => {
				el.textContent = info.shareText;
			});
			root.querySelectorAll("[data-m-desc]").forEach((el) => {
				el.textContent = info.description || "";
			});
		}

		// The node list: one row per lens, the open one showing its nodes as
		// chips. Choosing a node selects it and pans its lens on screen.
		function fillNodeList() {
			nodeList.innerHTML = "";
			chart.stages.forEach((entry) => {
				const group = document.createElement("section");
				group.className = "m-nodelist__stage";
				group.style.setProperty("--m-stage-color", `var(${entry.colorVar})`);
				const isOpen = entry.stage === openStage;
				group.classList.toggle("is-open", isOpen);

				const head = document.createElement("button");
				head.type = "button";
				head.className = "m-nodelist__head";
				head.setAttribute("aria-expanded", String(isOpen));
				const label = document.createElement("span");
				label.textContent = entry.label;
				head.append(label);
				head.addEventListener("click", () => {
					openStage = isOpen ? null : entry.stage;
					fillNodeList();
				});
				group.append(head);

				if (isOpen) {
					const chips = document.createElement("div");
					chips.className = "m-nodelist__chips";
					entry.nodes.forEach((node) => {
						const chip = document.createElement("button");
						chip.type = "button";
						chip.className = "m-nodelist__chip";
						chip.classList.toggle("is-selected", node.id === selection?.id);
						chip.textContent = node.label;
						chip.addEventListener("click", () => {
							chart.select(node.id);
							showStage(entry.stage);
							drawers.set(null);
						});
						chips.append(chip);
					});
					group.append(chips);
				}
				nodeList.append(group);
			});
		}

		// Clicking empty space anywhere on the Explore Emissions stage -- including
		// the sidebar above/below the selected node's text panel and the margins
		// around the Sankey -- clears the active node selection.
		const KEEP_SELECTION_SELECTOR = [
			".sankey-node",
			"[data-m-nodes-panel]",
			"[data-m-lensnav]",
			"[data-m-info]",
			".m-explore__bar",
			"[data-m-drawer]"
		].join(", ");

		let pointerDownInPanel = false;
		root.addEventListener("pointerdown", (event) => {
			pointerDownInPanel = Boolean(event.target instanceof Element && event.target.closest("[data-m-nodes-panel]"));
		});

		root.addEventListener("click", (event) => {
			const startedInPanel = pointerDownInPanel;
			pointerDownInPanel = false;
			if (!chart.selectedId() || drawers.open() || startedInPanel) {
				return;
			}
			if (window.getSelection()?.toString()) {
				return;
			}
			if (event.target instanceof Element && event.target.closest(KEEP_SELECTION_SELECTOR)) {
				return;
			}
			chart.select(null);
		});

		onResize(pan.viewport, () => {
			if (wideMedia.matches && drawers.open()) {
				drawers.set(null);
			}
			const selectedId = chart.selectedId();
			chart = build(svg, { onSelect });
			if (selectedId) {
				chart.select(selectedId);
			}
			pan.apply(false);
		});

		return {
			closeDrawer: () => drawers.set(null)
		};
	}

	// Desktop-only 3rd slide inside #explore-emissions: reveals the AI Growth
	// CTA by sliding it up over the stationary explorer while measuring its
	// rendered height so .m-nodes-sidebar__main shifts up to match. Detached on
	// phones and portrait tablets so they keep a clean 2-slide flow.
	function setupExploreCtaSlide(mobileSections, onModeChange) {
		const section = document.getElementById("explore-emissions");
		const wrapper = section?.querySelector(":scope > .swiper-wrapper");
		const ctaSlide = section?.querySelector("[data-m-explore-cta-slide]");
		const ctaButton = ctaSlide?.querySelector("[data-m-side-journey-cta]");
		const entry = mobileSections.sections.find(({ el }) => el === section);
		const exploreSwiper = entry?.swiper;
		if (!section || !wrapper || !ctaSlide || !ctaButton || !exploreSwiper) {
			return null;
		}

		const wideMedia = matchMedia("(min-width: 901px) and (min-aspect-ratio: 1/1)");
		let observer = null;

		function updateHeight() {
			const h = Math.ceil(ctaButton.getBoundingClientRect().height);
			if (h > 0) {
				section.style.setProperty("--m-nodes-cta-h", `${h}px`);
			}
		}

		function syncMode() {
			if (wideMedia.matches) {
				if (ctaSlide.parentNode !== wrapper) {
					wrapper.appendChild(ctaSlide);
					exploreSwiper.update();
				}
				if (!observer) {
					observer = new ResizeObserver(updateHeight);
					observer.observe(ctaButton);
				}
				updateHeight();
			} else {
				observer?.disconnect();
				observer = null;
				section.style.removeProperty("--m-nodes-cta-h");
				if (ctaSlide.parentNode === wrapper) {
					ctaSlide.remove();
					if (exploreSwiper.activeIndex > 1) {
						exploreSwiper.slideTo(1, 0);
					}
					exploreSwiper.update();
				}
			}
			syncSlideState(exploreSwiper);
			onModeChange?.();
		}

		wideMedia.addEventListener("change", syncMode);
		syncMode();
	}

	// --- Optional AI Growth side-journey (Explore Emissions CTA -> return to Explore Emissions)
	//
	// Revealed only when the user clicks the bottom-left CTA on Explore Emissions.
	// Slide 1 shows the live 7-stage Sankey with 4_Computing infrastructure
	// prominently highlighted; Slides 2-9 animate a continuous GSAP-driven
	// comparison bar chart (morphing the highlighted node into Bar 1 at 0.27 Gt,
	// growing to 0.99 Gt in 2040 with the dashed reference line, revealing the
	// four power-source comparison bars and orbital uncertainty brackets, and
	// collapsing back to 0.27 Gt in 2025 before returning to Explore Emissions).

	const AI_GROWTH_DATA = {
		baseline2025: 0.27,
		highDemandGrid: 0.99,
		comparisonBars: [
			{
				key: "naturalGas",
				value: 1.7,
				display: "1.7 Gt",
				labelKey: "aiGrowth.bar.naturalGas",
				img: "ai-natural-gas.webp",
				growStart: 0.35,
				growEnd: 0.45,
				dimAt: 0.48
			},
			{
				key: "solarBattery",
				value: 0.3,
				display: "0.3 Gt",
				labelKey: "aiGrowth.bar.solarBattery",
				img: "ai-solar-battery.webp",
				growStart: 0.47,
				growEnd: 0.56,
				dimAt: 0.59
			},
			{
				key: "geothermal",
				value: 0.1,
				display: "0.1 Gt",
				labelKey: "aiGrowth.bar.geothermal",
				img: "ai-geothermal.webp",
				growStart: 0.58,
				growEnd: 0.66,
				dimAt: 0.69
			},
			{
				key: "solarOrbit",
				value: 0.3,
				display: "0.3 Gt",
				uncertainDisplay: "~0.3 Gt",
				labelKey: "aiGrowth.bar.solarOrbit",
				img: "ai-solar-orbit.webp",
				growStart: 0.68,
				growEnd: 0.77,
				dimAt: 1.1,
				uncertainty: { lowGt: 0.1, highGt: 0.55 }
			}
		]
	};

	function setupAiGrowth(aiGrowthCtx, mobileSections, chapterBar) {
		const section = document.querySelector("[data-m-side-journey]");
		const ctaButton = document.querySelector("[data-m-side-journey-cta]");
		const continueButton = section?.querySelector("[data-m-ai-continue]");
		const sankeySvg = section?.querySelector("[data-m-ai-sankey]");
		const barsSvg = section?.querySelector("[data-m-ai-bars]");
		const tickerEl = section?.querySelector("[data-m-ai-ticker]");
		const tickerTrack = section?.querySelector("[data-m-ai-ticker-track]");
		const visualHost = section?.querySelector('[data-m-visual="ai-growth"]');

		if (!section || !ctaButton || !sankeySvg || !barsSvg || !visualHost) {
			return null;
		}

		const SVG_NS = "http://www.w3.org/2000/svg";
		const svgEl = (tag, attrs = {}) => {
			const node = document.createElementNS(SVG_NS, tag);
			Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
			return node;
		};
		const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
		const lerp = (a, b, t) => a + (b - a) * t;
		const smoothstep = (t) => {
			const c = clamp01(t);
			return c * c * (3 - 2 * c);
		};
		const win = (p, a, b) => (b <= a ? (p >= b ? 1 : 0) : smoothstep((p - a) / (b - a)));

		const sectionIndex = mobileSections.sections.findIndex(({ el }) => el === section);
		const sectionSwiper = mobileSections.sections[sectionIndex]?.swiper || null;

		// Build the persistent 2025..2040 vertical year ticker.
		const TICKER_START = 2025;
		const TICKER_END = 2040;
		const tickerRows = [];
		if (tickerTrack) {
			tickerTrack.innerHTML = "";
			for (let year = TICKER_START; year <= TICKER_END; year++) {
				const row = document.createElement("div");
				row.className = "m-ai-ticker__row";
				row.dataset.year = String(year);
				const label = document.createElement("span");
				label.className = "m-ai-ticker__year";
				label.textContent = String(year);
				row.append(label);
				if (year < TICKER_END) {
					const tick = document.createElement("span");
					tick.className = "m-ai-ticker__line";
					row.append(tick);
				}
				tickerTrack.append(row);
				tickerRows.push({ year, row, label });
			}
		}

		let sankeyChart = null;
		let barsView = null;
		let builtOnce = false;
		const clock = { p: 0 };
		let tween = null;

		function appendMultilineText(textEl, str, x, lineHeightEm = 1.2) {
			textEl.textContent = "";
			const lines = String(str || "").split("\n");
			lines.forEach((line, idx) => {
				const tspan = svgEl("tspan", {
					x: String(x),
					dy: idx === 0 ? "0" : `${lineHeightEm}em`
				});
				tspan.textContent = line;
				textEl.append(tspan);
			});
		}

		function buildBarsView() {
			const rect = visualHost.getBoundingClientRect();
			const w = Math.max(360, Math.floor(rect.width));
			const h = Math.max(360, Math.floor(rect.height));

			barsSvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
			barsSvg.setAttribute("width", String(w));
			barsSvg.setAttribute("height", String(h));
			barsSvg.innerHTML = "";

			const maxGt = Math.max(
				AI_GROWTH_DATA.highDemandGrid,
				...AI_GROWTH_DATA.comparisonBars.map((bar) => Math.max(bar.value, bar.uncertainty?.highGt || 0))
			);
			// Chart geometry: left title block + 5 cleanly spaced columns.
			const titleAreaW = Math.min(200, Math.max(135, Math.round(w * 0.24)));
			const chartRightPad = Math.max(20, Math.round(w * 0.05));
			const colsAreaW = Math.max(220, w - titleAreaW - chartRightPad);
			const colCount = 1 + AI_GROWTH_DATA.comparisonBars.length;
			const barW = Math.min(58, Math.max(34, Math.round(colsAreaW / (colCount * 1.85))));
			const colGap = Math.min(34, Math.max(14, Math.round((colsAreaW - colCount * barW) / Math.max(colCount - 1, 1) * 0.62)));
			const totalColsW = colCount * barW + (colCount - 1) * colGap;
			const startX = titleAreaW + Math.max(16, Math.round((colsAreaW - totalColsW) * 0.35));
			const baselineY = Math.round(h * 0.8);
			const topPad = Math.round(h * 0.16);
			const maxBarH = Math.max(180, baselineY - topPad);
			const gtToPx = (gt) => (gt / maxGt) * maxBarH;

			const defs = svgEl("defs");
			// Soft warm glow filter used on the Computing infrastructure highlight & morphing bar.
			const glowFilter = svgEl("filter", {
				id: "ai-node-glow",
				x: "-60%",
				y: "-180%",
				width: "220%",
				height: "460%"
			});
			glowFilter.append(
				svgEl("feGaussianBlur", { stdDeviation: "4", result: "blur" }),
				(() => {
					const merge = svgEl("feMerge");
					merge.append(svgEl("feMergeNode", { in: "blur" }), svgEl("feMergeNode", { in: "SourceGraphic" }));
					return merge;
				})()
			);
			defs.append(glowFilter);
			barsSvg.append(defs);

			// Left label ("Powering / Computing / infrastructure"), anchored beside Bar 1.
			const titleX = Math.max(8, startX - Math.min(165, Math.max(125, Math.round(w * 0.18))));
			const titleY = baselineY - Math.max(46, Math.round(gtToPx(AI_GROWTH_DATA.baseline2025) * 0.72));
			const titleEl = svgEl("text", {
				class: "m-ai-bars__title",
				x: String(titleX),
				y: String(titleY)
			});
			appendMultilineText(titleEl, siteCopy("aiGrowth.chartTitle"), titleX, 1.18);
			barsSvg.append(titleEl);

			// Horizontal dashed benchmark line tracking Bar 1's top edge (appears at 0.99 Gt on Slide 3).
			const refLine = svgEl("line", {
				class: "m-ai-bars__refline",
				x1: String(startX - 18),
				x2: String(startX + barW),
				y1: String(baselineY),
				y2: String(baselineY)
			});
			barsSvg.append(refLine);

			// Comparison bars (rendered BEFORE Bar 1 so they tuck behind Bar 1 during collapse).
			const compGroup = svgEl("g", { class: "m-ai-bars__comparisons" });
			barsSvg.append(compGroup);

			const compEls = AI_GROWTH_DATA.comparisonBars.map((bar, idx) => {
				const colX = startX + (idx + 1) * (barW + colGap);
				const fullH = Math.max(8, gtToPx(bar.value));
				const clipId = `ai-bar-clip-${bar.key}`;
				const clipPath = svgEl("clipPath", { id: clipId });
				const clipRect = svgEl("rect", {
					x: String(colX),
					y: String(baselineY),
					width: String(barW),
					height: "0"
				});
				clipPath.append(clipRect);
				defs.append(clipPath);

				const g = svgEl("g", { class: "m-ai-bars__col" });
				const imgWrap = svgEl("g", { "clip-path": `url(#${clipId})` });
				// Slight overscan gives crisp full-bleed slicing at any bar height.
				const imgH = Math.max(fullH, 60);
				const img = svgEl("image", {
					href: bar.img,
					x: String(colX),
					y: String(baselineY - imgH),
					width: String(barW),
					height: String(imgH),
					preserveAspectRatio: "xMidYMid slice"
				});
				imgWrap.append(img);

				// Optional uncertainty indicator (horizontal caps above & below top edge + dashed stem + range band).
				let uncertaintyEls = null;
				if (bar.uncertainty) {
					const cx = colX + barW / 2;
					const capHalfW = Math.round(barW * 0.44);
					const barTopY = baselineY - fullH;
					const highY = baselineY - Math.max(fullH + 14, gtToPx(bar.uncertainty.highGt));
					const lowY = Math.min(baselineY - 6, baselineY - Math.max(6, gtToPx(bar.uncertainty.lowGt)));

					const ug = svgEl("g", { class: "m-ai-bars__uncertainty" });
					const band = svgEl("rect", {
						class: "m-ai-bars__uncertainty-band",
						x: String(colX),
						y: String(barTopY),
						width: String(barW),
						height: "0"
					});
					const stem = svgEl("line", {
						class: "m-ai-bars__uncertainty-stem",
						x1: String(cx),
						x2: String(cx),
						y1: String(barTopY),
						y2: String(barTopY)
					});
					const upperCap = svgEl("line", {
						class: "m-ai-bars__uncertainty-cap",
						x1: String(cx - capHalfW),
						x2: String(cx + capHalfW),
						y1: String(barTopY),
						y2: String(barTopY)
					});
					const lowerCap = svgEl("line", {
						class: "m-ai-bars__uncertainty-cap",
						x1: String(cx - capHalfW),
						x2: String(cx + capHalfW),
						y1: String(barTopY),
						y2: String(barTopY)
					});
					const upArrow = svgEl("path", { class: "m-ai-bars__uncertainty-arrow" });
					const downArrow = svgEl("path", { class: "m-ai-bars__uncertainty-arrow" });

					ug.append(band, stem, upperCap, lowerCap, upArrow, downArrow);
					g.append(imgWrap, ug);
					uncertaintyEls = { ug, band, stem, upperCap, lowerCap, upArrow, downArrow, cx, barTopY, highY, lowY };
				} else {
					g.append(imgWrap);
				}

				const valText = svgEl("text", {
					class: "m-ai-bars__value",
					x: String(colX + barW / 2),
					y: String(baselineY - fullH - 10),
					"text-anchor": "middle"
				});
				valText.textContent = bar.display;

				const labelText = svgEl("text", {
					class: "m-ai-bars__label",
					x: String(colX + barW / 2),
					y: String(baselineY + 20),
					"text-anchor": "middle"
				});
				appendMultilineText(labelText, siteCopy(bar.labelKey), colX + barW / 2, 1.2);

				g.append(valText, labelText);
				compGroup.append(g);

				return {
					bar,
					colX,
					fullH,
					g,
					clipRect,
					valText,
					labelText,
					uncertaintyEls
				};
			});

			const focusBox = sankeyChart?.nodeBox?.(aiGrowthCtx?.focusNodeId) || null;
			const startBox = focusBox
				? {
					x: (focusBox.x / Math.max(focusBox.viewW, 1)) * w,
					y: (focusBox.y / Math.max(focusBox.viewH, 1)) * h,
					width: (focusBox.width / Math.max(focusBox.viewW, 1)) * w,
					height: Math.max(4, (focusBox.height / Math.max(focusBox.viewH, 1)) * h)
				}
				: null;

			// Slide 1 callout beacon layered directly over 4_Computing infrastructure on the Sankey.
			let beaconGroup = null;
			if (startBox) {
				const selectedNodeEl = sankeySvg.querySelector(".sankey-node.is-selected");
				const nodeBBox = selectedNodeEl?.getBBox?.() || null;
				const scaleX = focusBox ? w / Math.max(focusBox.viewW, 1) : 1;
				const scaleY = focusBox ? h / Math.max(focusBox.viewH, 1) : 1;
				const padX = 10;
				const padY = 10;
				const rawW = nodeBBox && nodeBBox.width > 0 ? nodeBBox.width * scaleX + padX * 2 : 168;
				const rawH = nodeBBox && nodeBBox.height > 0 ? Math.max(34, nodeBBox.height * scaleY + padY * 2) : 36;
				const centerY = startBox.y + startBox.height / 2;
				const frameX = Math.max(6, startBox.x - padX);
				const frameW = Math.min(rawW, Math.max(120, w - frameX - 8));
				const frameH = rawH;
				const frameY = centerY - frameH / 2;

				beaconGroup = svgEl("g", { class: "m-ai-bars__beacon" });
				const pulseRing = svgEl("rect", {
					class: "m-ai-bars__beacon-pulse",
					x: String(frameX - 4),
					y: String(frameY - 4),
					width: String(frameW + 8),
					height: String(frameH + 8),
					rx: "6"
				});
				const frameRect = svgEl("rect", {
					class: "m-ai-bars__beacon-frame",
					x: String(frameX),
					y: String(frameY),
					width: String(frameW),
					height: String(frameH),
					rx: "4"
				});
				const tagText = svgEl("text", {
					class: "m-ai-bars__beacon-tag",
					x: String(frameX + 2),
					y: String(frameY + frameH + 15)
				});
				tagText.textContent = `${AI_GROWTH_DATA.baseline2025.toFixed(2)} Gt · 2025`;
				beaconGroup.append(pulseRing, frameRect, tagText);
				barsSvg.append(beaconGroup);
			}

			// Bar 1 (Computing infrastructure baseline / grid mix) on top.
			const bar1Group = svgEl("g", { class: "m-ai-bars__primary" });
			const bar1Rect = svgEl("rect", {
				class: "m-ai-bars__rect m-ai-bars__rect--primary",
				x: String(startBox ? startBox.x : startX),
				y: String(startBox ? startBox.y : baselineY),
				width: String(startBox ? startBox.width : barW),
				height: String(startBox ? startBox.height : 0)
			});
			const bar1Value = svgEl("text", {
				class: "m-ai-bars__value",
				x: String(startX + barW / 2),
				y: String(baselineY - 10),
				"text-anchor": "middle"
			});
			const bar1Label = svgEl("text", {
				class: "m-ai-bars__label",
				x: String(startX + barW / 2),
				y: String(baselineY + 20),
				"text-anchor": "middle"
			});
			bar1Group.append(bar1Rect, bar1Value, bar1Label);
			barsSvg.append(bar1Group);

			return {
				w,
				h,
				startX,
				barW,
				totalColsW,
				baselineY,
				gtToPx,
				titleEl,
				refLine,
				compEls,
				beaconGroup,
				bar1Rect,
				bar1Value,
				bar1Label,
				startBox
			};
		}

		function drawTicker(p) {
			if (!tickerEl || !tickerTrack || !tickerRows.length) {
				return;
			}
			// Visible on Slides 2-3 (0.16..0.32) and Slide 9 rewind (0.89..1.00).
			let opacity = 0;
			if (p < 0.44) {
				opacity = win(p, 0.09, 0.15) * (1 - win(p, 0.33, 0.39));
			} else {
				opacity = win(p, 0.89, 0.93);
			}
			tickerEl.style.opacity = opacity.toFixed(3);
			tickerEl.style.visibility = opacity <= 0.005 ? "hidden" : "visible";

			let yearFloat = TICKER_START;
			if (p <= 0.16) {
				yearFloat = TICKER_START;
			} else if (p <= 0.32) {
				yearFloat = lerp(TICKER_START, TICKER_END, win(p, 0.17, 0.31));
			} else if (p <= 0.89) {
				yearFloat = TICKER_END;
			} else {
				yearFloat = lerp(TICKER_END, TICKER_START, win(p, 0.9, 0.99));
			}

			// Center active year inside the ticker viewport's highlight box using the rendered row height.
			const rowStep = tickerRows[0]?.row.offsetHeight || 54;
			const viewportH = tickerEl.querySelector(".m-ai-ticker__viewport")?.clientHeight || 252;
			const centerOffset = viewportH / 2 - rowStep / 2;
			const offsetY = centerOffset - (yearFloat - TICKER_START) * rowStep;
			tickerTrack.style.transform = `translate3d(0, ${offsetY.toFixed(2)}px, 0)`;

			tickerRows.forEach(({ year, row }) => {
				const dist = Math.abs(year - yearFloat);
				const alpha = Math.max(0.14, 1 - dist * 0.24);
				row.style.opacity = alpha.toFixed(3);
				row.classList.toggle("is-active", dist < 0.45);
			});
		}

		function draw(p) {
			drawTicker(p);

			// Beat A (0.00 -> 0.05): Sankey fades away while the highlighted Computing infrastructure
			// node stays at full opacity inside barsSvg, visibly detaching before gliding into Bar 1.
			const sankeyOut = win(p, 0.0, 0.055);
			sankeySvg.style.opacity = (1 - sankeyOut).toFixed(3);
			sankeySvg.style.visibility = sankeyOut >= 0.995 ? "hidden" : "visible";

			barsSvg.style.opacity = "1";
			barsSvg.style.visibility = "visible";

			if (!barsView) {
				return;
			}

			const {
				startX,
				barW,
				totalColsW,
				baselineY,
				gtToPx,
				titleEl,
				refLine,
				compEls,
				beaconGroup,
				bar1Rect,
				bar1Value,
				bar1Label,
				startBox
			} = barsView;

			// Slide 1 callout beacon fades as the Sankey recedes and the node detaches.
			if (beaconGroup) {
				const beaconAlpha = 1 - win(p, 0.01, 0.06);
				beaconGroup.style.opacity = beaconAlpha.toFixed(3);
				beaconGroup.style.visibility = beaconAlpha <= 0.005 ? "hidden" : "visible";
			}

			// Bar 1 Gt across the full story: 0.27 -> 0.99 -> 0.27.
			let gt1 = AI_GROWTH_DATA.baseline2025;
			if (p <= 0.88) {
				gt1 = lerp(AI_GROWTH_DATA.baseline2025, AI_GROWTH_DATA.highDemandGrid, win(p, 0.17, 0.31));
			} else {
				gt1 = lerp(AI_GROWTH_DATA.highDemandGrid, AI_GROWTH_DATA.baseline2025, win(p, 0.9, 0.99));
			}

			const targetH1 = Math.max(6, gtToPx(gt1));
			const targetY1 = baselineY - targetH1;
			// Beat B (0.04 -> 0.14): Detached node glides leftward and expands into Bar 1 (0.27 Gt).
			const morphT = win(p, 0.04, 0.14);

			const b1X = startBox && p < 0.16 ? lerp(startBox.x, startX, morphT) : startX;
			const b1Y = startBox && p < 0.16 ? lerp(startBox.y, targetY1, morphT) : targetY1;
			const b1W = startBox && p < 0.16 ? lerp(startBox.width, barW, morphT) : barW;
			const b1H = startBox && p < 0.16 ? lerp(startBox.height, targetH1, morphT) : targetH1;

			bar1Rect.setAttribute("x", b1X.toFixed(2));
			bar1Rect.setAttribute("y", b1Y.toFixed(2));
			bar1Rect.setAttribute("width", b1W.toFixed(2));
			bar1Rect.setAttribute("height", b1H.toFixed(2));

			// Highlight stroke & soft glow stay crisp on Slide 1 and during the glide, then ease cleanly away.
			const glowAmt = 1 - win(p, 0.09, 0.15);
			bar1Rect.setAttribute("stroke", "#fff8ee");
			bar1Rect.setAttribute("stroke-opacity", (glowAmt * 0.95).toFixed(3));
			bar1Rect.setAttribute("stroke-width", (glowAmt * 1.6).toFixed(2));
			bar1Rect.setAttribute("filter", glowAmt > 0.05 ? "url(#ai-node-glow)" : "none");

			// Beat C (0.10 -> 0.16): Chart title, value, and baseline label fade in as Bar 1 lands.
			const chromeIn = win(p, 0.1, 0.16);
			const bar1Dimmed = p >= 0.37 && p <= 0.95;
			const bar1TextColor = bar1Dimmed ? "var(--color-device)" : "var(--color-white)";

			titleEl.style.opacity = chromeIn.toFixed(3);
			bar1Value.style.opacity = chromeIn.toFixed(3);
			bar1Value.style.fill = bar1TextColor;
			bar1Value.textContent = `${gt1.toFixed(2)} Gt`;
			bar1Value.setAttribute("y", (targetY1 - 10).toFixed(2));

			bar1Label.style.opacity = chromeIn.toFixed(3);
			bar1Label.style.fill = bar1TextColor;
			bar1Label.textContent = p >= 0.23 && p <= 0.95
				? siteCopy("aiGrowth.bar.gridMix")
				: siteCopy("aiGrowth.bar.baseline");

			// Dashed reference line stays hidden on Slide 2 (0.27 Gt), appears & sweeps right
			// as Bar 1 grows to 0.99 Gt on Slide 3, then retracts & fades on Slide 9.
			const fullRefEnd = startX + totalColsW + 24;
			const shortRefEnd = startX + barW + 12;
			const refIn = win(p, 0.22, 0.3);
			const refSweep = win(p, 0.23, 0.32);
			const refOut = 1 - win(p, 0.91, 0.97);
			const refRetract = win(p, 0.9, 0.97);
			const refSpanT = clamp01(refSweep * (1 - refRetract));
			const refX2 = lerp(shortRefEnd, fullRefEnd, refSpanT);
			refLine.style.opacity = (refIn * refOut * 0.85).toFixed(3);
			refLine.setAttribute("y1", targetY1.toFixed(2));
			refLine.setAttribute("y2", targetY1.toFixed(2));
			refLine.setAttribute("x2", refX2.toFixed(2));

			// Photo-clipped comparison bars + Slide 9 leftward collapse behind Bar 1.
			const collapseSlide = win(p, 0.89, 0.96);
			const collapseFade = win(p, 0.91, 0.97);
			const collapseLabelsOut = 1 - win(p, 0.89, 0.92);
			const orbitUncertT = win(p, 0.78, 0.87) * (1 - win(p, 0.88, 0.91));

			compEls.forEach(({ bar, colX, fullH, g, clipRect, valText, labelText, uncertaintyEls }) => {
				const growT = win(p, bar.growStart, bar.growEnd);
				if (growT <= 0.001 || collapseFade >= 0.999) {
					g.style.opacity = "0";
					g.style.visibility = "hidden";
					return;
				}
				g.style.visibility = "visible";

				// As the bar slides behind Bar 1, smoothly cap its height so tall bars
				// (like natural gas) never poke out above Bar 1 while shrinking.
				const grownH = fullH * growT;
				const collapsedH = Math.min(grownH, targetH1);
				const activeH = lerp(grownH, collapsedH, collapseSlide);
				const dx = (startX - colX) * collapseSlide;

				g.setAttribute("transform", `translate(${dx.toFixed(2)}, 0)`);
				g.style.opacity = (1 - collapseFade).toFixed(3);

				clipRect.setAttribute("y", (baselineY - activeH).toFixed(2));
				clipRect.setAttribute("height", Math.max(0, activeH).toFixed(2));

				const labelOpacity = clamp01(growT * 1.4) * collapseLabelsOut;
				const dimmed = p >= bar.dimAt;
				const color = dimmed ? "var(--color-device)" : "var(--color-white)";

				let valueY = baselineY - activeH - 10;
				let displayStr = bar.display;

				if (uncertaintyEls) {
					const { ug, band, stem, upperCap, lowerCap, upArrow, downArrow, cx, barTopY, highY, lowY } = uncertaintyEls;
					if (orbitUncertT <= 0.005) {
						ug.style.opacity = "0";
						ug.style.visibility = "hidden";
					} else {
						ug.style.visibility = "visible";
						ug.style.opacity = orbitUncertT.toFixed(3);
						const currHighY = lerp(barTopY, highY, orbitUncertT);
						const currLowY = lerp(barTopY, lowY, orbitUncertT);

						band.setAttribute("y", currHighY.toFixed(2));
						band.setAttribute("height", Math.max(0, currLowY - currHighY).toFixed(2));

						stem.setAttribute("y1", currHighY.toFixed(2));
						stem.setAttribute("y2", currLowY.toFixed(2));

						upperCap.setAttribute("y1", currHighY.toFixed(2));
						upperCap.setAttribute("y2", currHighY.toFixed(2));

						lowerCap.setAttribute("y1", currLowY.toFixed(2));
						lowerCap.setAttribute("y2", currLowY.toFixed(2));

						const aw = 4.5;
						const ah = 4;
						upArrow.setAttribute("d", `M ${(cx - aw).toFixed(2)} ${(currHighY + ah + 3).toFixed(2)} L ${cx.toFixed(2)} ${(currHighY + 3).toFixed(2)} L ${(cx + aw).toFixed(2)} ${(currHighY + ah + 3).toFixed(2)}`);
						downArrow.setAttribute("d", `M ${(cx - aw).toFixed(2)} ${(currLowY - ah - 3).toFixed(2)} L ${cx.toFixed(2)} ${(currLowY - 3).toFixed(2)} L ${(cx + aw).toFixed(2)} ${(currLowY - ah - 3).toFixed(2)}`);

						// Lift the value label smoothly above the upper horizontal cap so it never collides.
						valueY = Math.min(valueY, currHighY - 10);
						if (bar.uncertainDisplay && orbitUncertT > 0.35) {
							displayStr = bar.uncertainDisplay;
						}
					}
				}

				valText.textContent = displayStr;
				valText.style.opacity = labelOpacity.toFixed(3);
				valText.style.fill = color;
				valText.setAttribute("y", valueY.toFixed(2));

				labelText.style.opacity = labelOpacity.toFixed(3);
				labelText.style.fill = color;
			});
		}

		function rebuild() {
			if (section.hidden) {
				return;
			}
			sankeyChart = aiGrowthCtx?.sankey ? aiGrowthCtx.sankey(sankeySvg) : null;
			barsView = buildBarsView();
			builtOnce = true;
			draw(clock.p);
		}

		function go(target, animate, enter = {}) {
			tween?.kill();
			if (!animate || reduceMotion || !window.gsap) {
				clock.p = target;
				draw(target);
				return;
			}
			const duration = enter.duration ?? Math.min(1.8, 0.55 + Math.abs(target - clock.p) * 3.5);
			tween = gsap.to(clock, {
				p: target,
				duration,
				delay: enter.delay ?? 0,
				ease: enter.ease ?? "sine.inOut",
				onUpdate: () => draw(clock.p)
			});
		}

		function slideTiming(slide) {
			const data = slide?.dataset || {};
			return {
				duration: data.mDuration ? Number(data.mDuration) : undefined,
				delay: data.mDelay ? Number(data.mDelay) : undefined,
				ease: data.mEase
			};
		}

		onResize(visualHost, () => {
			if (!section.hidden) {
				rebuild();
			}
		});

		// Enter side-journey from the Explore Emissions bottom-left CTA.
		ctaButton.addEventListener("click", () => {
			if (mobileSections.isLocked() || sectionIndex === -1 || !sectionSwiper) {
				return;
			}
			if (section.hidden) {
				section.hidden = false;
				sectionSwiper.update();
				sectionSwiper.slideTo(0, 0);
				syncSlideState(sectionSwiper);
				clock.p = 0;
				rebuild();
				if (window.ScrollTrigger) {
					ScrollTrigger.refresh();
				}
			} else if (!builtOnce) {
				rebuild();
			}
			chapterBar?.update?.();
			mobileSections.scrollToSection(sectionIndex, { smooth: true });
			section.focus({ preventScroll: true });
		});

		// Final slide "scroll to continue" button returns cleanly to Explore Emissions
		// (matching Row 11's downward-scroll exit behavior).
		continueButton?.addEventListener("click", () => {
			if (mobileSections.isLocked() || sectionIndex === -1) {
				return;
			}
			let prevIndex = -1;
			for (let idx = sectionIndex - 1; idx >= 0; idx--) {
				if (mobileSections.sections[idx].el.offsetHeight > 0) {
					prevIndex = idx;
					break;
				}
			}
			if (prevIndex !== -1) {
				mobileSections.scrollToSection(prevIndex, { smooth: true });
			}
		});

		return {
			el: section,
			owns: (swiper) => swiper.el.closest(".m-section") === section,
			show(swiper, animate) {
				if (section.hidden) {
					return;
				}
				const slide = swiper.slides[swiper.activeIndex];
				const step = swiper.activeIndex - (swiper.previousIndex ?? swiper.activeIndex);
				const target = Number(slide?.dataset.mProgress) || 0;
				go(target, animate && Math.abs(step) <= 1, step === 1 ? slideTiming(slide) : {});
			},
			handleScrollEnd({ section: restingSection }) {
				if (section.hidden || restingSection?.el === section) {
					return;
				}
				tween?.kill();
				const collapsed = mobileSections.collapseSection(section);
				if (collapsed) {
					if (window.ScrollTrigger) {
						ScrollTrigger.refresh();
					}
					chapterBar?.update?.();
				}
			}
		};
	}

	// --- Chapter 3 Fervo walk (pages 33-36)
	//
	// Fervo's node as a bar that fills to its avoided share (33-34), its
	// carved chain fading in behind it (35), then desktop's walk chart rippling
	// the avoided emissions through every stage (36). The chart's resting
	// points are beats on desktop's walk timeline.

	function setupImpactsWalk(impacts) {
		const svg = document.querySelector("[data-m-walk-chart]");
		if (!svg || !impacts) {
			return null;
		}
		const section = svg.closest(".m-section");
		const bar = section.querySelector("[data-m-walk-bar]");
		const pctEl = section.querySelector("[data-m-walk-pct]");
		let chart = impacts.walk(svg);
		const clock = { p: 0, fill: 0 };
		let tween = null;

		function paint() {
			chart?.draw(clock.p);
			const pct = clock.fill * 100;
			bar.style.setProperty("--impacts-node-avoided-height", `${pct}%`);
			bar.style.setProperty("--impacts-node-remaining-height", `${100 - pct}%`);
			pctEl.textContent = siteCopy("impacts.avoidedPct", { pct: pct.toFixed(1) });
		}

		function fillFacts() {
			const facts = chart?.facts;
			if (!facts) {
				return;
			}
			section.querySelector("[data-m-walk-name]").textContent = facts.nodeLabel;
			bar.style.setProperty("--impacts-node-color", `var(${facts.stageVar})`);
			section.querySelectorAll("[data-m-walk-sentence]").forEach((el) => {
				el.innerHTML = facts.sentenceHtml;
			});
		}

		function go(topState, animate) {
			if (!chart) {
				return;
			}
			const p = chart.at(topState === "sankey" ? "ripple-cascade" : "avoided-in");
			const fill = topState === "empty" || topState === "bar-0" ? 0 : chart.facts.avoidedRatio;
			tween?.kill();
			if (!animate || reduceMotion || !window.gsap) {
				clock.p = p;
				clock.fill = fill;
				paint();
				return;
			}
			// The ripple through every stage gets more time than the bar filling.
			const duration = Math.abs(p - clock.p) > 0.01 ? 2.4 : 1.2;
			tween = gsap.to(clock, { p, fill, duration, ease: "sine.inOut", onUpdate: paint });
		}

		const rebuild = () => {
			chart = impacts.walk(svg);
			fillFacts();
			paint();
		};
		fillFacts();
		paint();
		// The first build has no avoided data: the chart can't carve yet.
		impacts.ready.then(() => {
			rebuild();
			go(section.dataset.topState, false);
		});
		onResize(svg.parentElement, rebuild);

		return {
			owns: (swiper) => swiper.el.closest(".m-section") === section,
			show(swiper, animate) {
				const slide = swiper.slides[swiper.activeIndex];
				const jump = Math.abs(swiper.activeIndex - (swiper.previousIndex ?? swiper.activeIndex)) > 1;
				go(slide?.dataset.topState, animate && !jump);
			}
		};
	}

	// --- Chapter 3 company explore (pages 38-41)
	//
	// The impacts Sankey carved to one portfolio company's chain, panned like
	// Chapter 1's. It opens on the walk's company; the company list picks
	// another (or, tapping the selected one again, none: the full graph).

	function setupCompanyExplore(impacts, themesModel, mobileSections) {
		const root = document.querySelector('[data-m-explore="companies"]');
		const svg = root?.querySelector("[data-m-explore-chart]");
		if (!svg || !impacts) {
			return null;
		}
		const wideMedia = matchMedia("(min-width: 901px) and (min-aspect-ratio: 1/1)");
		const infoEl = root.querySelector("[data-m-company]");
		const companyList = root.querySelector("[data-m-companylist]");
		const bars = [...root.querySelectorAll("[data-m-company-bar]")];
		const nodes = [...root.querySelectorAll("[data-m-company-node]")];
		const pcts = [...root.querySelectorAll("[data-m-company-pct]")];
		const mores = [...root.querySelectorAll("[data-m-company-more]")];
		const tabs = [...root.querySelectorAll("[data-m-tab]")];
		const panels = Object.fromEntries(
			[...root.querySelectorAll("[data-m-tab-panel]")].map((el) => [el.dataset.mTabPanel, el])
		);
		const logos = [...root.querySelectorAll("[data-m-company-logo]")];
		logos.forEach((logo) => {
			logo.addEventListener("error", () => {
				logo.hidden = true;
			});
		});

		// Desktop left-column detail tabs + right-column theme tabs & horizontal company bar.
		const deskPrompt = root.querySelector("[data-m-desk-prompt]");
		const deskContent = root.querySelector("[data-m-desk-content]");
		const deskBullets = root.querySelector("[data-m-desk-bullets]");
		const deskOverview = root.querySelector("[data-m-desk-overview]");
		const deskTabs = [...root.querySelectorAll("[data-m-desk-tab]")];
		const deskPanels = Object.fromEntries(
			[...root.querySelectorAll("[data-m-desk-panel]")].map((el) => [el.dataset.mDeskPanel, el])
		);
		const themesRoot = root.querySelector("[data-m-impacts-themes]");
		const themeTabButtons = [];
		const themePanels = new Map();
		const themeCompanyButtons = [];

		let selected =
			themesModel.flatMap((theme) => theme.companies).find((company) => company.businessId === impacts.walkCompany) ||
			null;
		let activeThemeSlug =
			themesModel.find((theme) => theme.companies.includes(selected))?.slug || themesModel[0]?.slug || null;
		let chart = impacts.explore(svg, { company: selected });
		const pan = setupPan(root, () => chart);
		const drawers = setupDrawers(root, mobileSections, (name) => {
			if (name === "companies") {
				fillCompanyList();
			}
		});

		function wireTablistKeys(tabButtons, activate) {
			tabButtons.forEach((tab, index) => {
				tab.addEventListener("keydown", (event) => {
					let nextIndex = null;
					if (event.key === "ArrowRight") {
						nextIndex = (index + 1) % tabButtons.length;
					} else if (event.key === "ArrowLeft") {
						nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
					} else if (event.key === "Home") {
						nextIndex = 0;
					} else if (event.key === "End") {
						nextIndex = tabButtons.length - 1;
					}
					if (nextIndex === null) {
						return;
					}
					event.preventDefault();
					const nextTab = tabButtons[nextIndex];
					activate(nextTab);
					nextTab.focus();
				});
			});
		}

		function select(company, animate = true) {
			selected = company;
			chart = impacts.explore(svg, { company });
			fillInfo();
			pan.apply(false);
			focus(animate);
		}

		// The company's own lens first, as far right as the pan goes.
		function focus(animate) {
			if (chart.focusStage) {
				pan.setWindow(chart.focusStage - 1, animate);
			}
		}

		function syncThemeButtons() {
			themeCompanyButtons.forEach(({ button, company }) => {
				const isActive = company === selected;
				button.classList.toggle("is-active", isActive);
				button.setAttribute("aria-pressed", String(isActive));
			});
		}

		function setActiveTheme(slug, { scrollSelected = false } = {}) {
			if (!slug) {
				return;
			}
			activeThemeSlug = slug;
			themeTabButtons.forEach((tab) => {
				const active = tab.dataset.theme === slug;
				tab.classList.toggle("is-active", active);
				tab.setAttribute("aria-selected", String(active));
				tab.tabIndex = active ? 0 : -1;
			});
			themePanels.forEach((panel, key) => {
				const active = key === slug;
				panel.hidden = active ? false : "until-found";
			});
			if (scrollSelected) {
				const activeEntry = themeCompanyButtons.find(
					({ company, themeSlug }) => company === selected && themeSlug === slug
				);
				activeEntry?.button.scrollIntoView({ block: "nearest", inline: "nearest" });
			}
		}

		function fillInfo() {
			const facts = chart.facts;
			infoEl.hidden = !facts;
			if (deskPrompt) {
				deskPrompt.hidden = Boolean(facts);
			}
			if (deskContent) {
				deskContent.hidden = !facts;
			}
			drawers.toggles.details.hidden = !facts;
			root.classList.toggle("has-selection", Boolean(facts));
			syncThemeButtons();
			if (!facts) {
				mores.forEach((more) => {
					more.hidden = true;
					more.href = "#";
				});
				if (drawers.open() === "details") {
					drawers.set(null);
				}
				return;
			}
			root.style.setProperty("--m-stage-color", `var(${facts.nodeStageVar})`);
			logos.forEach((logo) => {
				logo.hidden = false;
				logo.src = facts.logoSrc;
				logo.alt = siteCopy("mobile.explore.logoAlt", { company: selected.label });
			});
			const pct = facts.loading ? 0 : Math.round(facts.avoidedRatio * 100);
			bars.forEach((bar) => {
				bar.style.setProperty("--impacts-node-color", `var(${facts.nodeStageVar})`);
				bar.style.setProperty("--impacts-node-avoided-height", `${pct}%`);
				bar.style.setProperty("--impacts-node-remaining-height", `${100 - pct}%`);
			});
			nodes.forEach((el) => {
				el.textContent = facts.nodeLabelText;
			});
			const pctText = facts.loading ? siteCopy("impacts.loading") : facts.percentageText;
			pcts.forEach((el) => {
				el.textContent = pctText;
			});
			root.querySelectorAll("[data-m-company-sentence]").forEach((el) => {
				el.innerHTML = facts.sentenceHtml;
			});
			fillList(panels.analysis, selected.bullets);
			fillList(panels.overview, selected.overview);
			if (deskBullets) {
				fillList(deskBullets, selected.bullets);
			}
			if (deskOverview) {
				fillList(deskOverview, selected.overview);
			}
			mores.forEach((more) => {
				more.hidden = !selected.url;
				more.href = selected.url || "#";
			});
		}

		// Authored copy that may carry inline markup, as on desktop's card.
		function fillList(el, items) {
			el.innerHTML = "";
			(items?.length ? items : [siteCopy("impacts.noDetails")]).forEach((text) => {
				const li = document.createElement("li");
				li.innerHTML = text;
				el.append(li);
			});
		}

		function setTab(id) {
			tabs.forEach((tab) => {
				const active = tab.dataset.mTab === id;
				tab.classList.toggle("is-active", active);
				tab.setAttribute("aria-selected", String(active));
			});
			Object.entries(panels).forEach(([key, el]) => {
				el.hidden = key !== id;
			});
		}
		tabs.forEach((tab) => tab.addEventListener("click", () => setTab(tab.dataset.mTab)));
		setTab("analysis");

		function setDeskTab(id) {
			deskTabs.forEach((tab) => {
				const active = tab.dataset.mDeskTab === id;
				tab.classList.toggle("is-active", active);
				tab.setAttribute("aria-selected", String(active));
				tab.tabIndex = active ? 0 : -1;
			});
			Object.entries(deskPanels).forEach(([key, el]) => {
				const active = key === id;
				el.hidden = active ? false : "until-found";
				if (active) {
					el.setAttribute("tabindex", "0");
				} else {
					el.removeAttribute("tabindex");
				}
			});
		}
		deskTabs.forEach((tab) => tab.addEventListener("click", () => setDeskTab(tab.dataset.mDeskTab)));
		wireTablistKeys(deskTabs, (tab) => setDeskTab(tab.dataset.mDeskTab));
		Object.entries(deskPanels).forEach(([key, panel]) => {
			panel.addEventListener("beforematch", () => setDeskTab(key));
		});
		setDeskTab("avoided");

		// Desktop right-column theme tabs + wrapping horizontal company buttons.
		// Switching a theme tab switches only the visible company buttons (current
		// company & chart remain displayed until a company button is clicked).
		if (themesRoot) {
			themesRoot.innerHTML = "";
			const tablist = document.createElement("div");
			tablist.className = "m-impacts-themes__tabs";
			tablist.setAttribute("role", "tablist");
			tablist.setAttribute("aria-label", "Portfolio themes");

			const panelsWrap = document.createElement("div");
			panelsWrap.className = "m-impacts-themes__panels";

			themesModel.forEach((theme) => {
				const themeColor = `var(${THEME_COLOR_VARS[theme.slug] || "--color-white"})`;
				const tabId = `impacts-theme-tab-${theme.slug.toLowerCase()}`;

				const tab = document.createElement("button");
				tab.type = "button";
				tab.id = tabId;
				tab.className = "m-impacts-themes__tab";
				tab.setAttribute("role", "tab");
				tab.dataset.theme = theme.slug;
				tab.style.setProperty("--m-theme-color", themeColor);
				tab.textContent = theme.label;
				tab.addEventListener("click", () => {
					setActiveTheme(theme.slug);
				});
				tablist.append(tab);
				themeTabButtons.push(tab);

				const panel = document.createElement("div");
				panel.className = "m-impacts-themes__panel";
				panel.setAttribute("role", "tabpanel");
				panel.setAttribute("aria-labelledby", tabId);
				panel.dataset.theme = theme.slug;
				panel.addEventListener("beforematch", () => setActiveTheme(theme.slug));

				const scroller = document.createElement("div");
				scroller.className = "m-impacts-themes__scroller";
				scroller.setAttribute("role", "group");
				scroller.setAttribute("aria-label", `${theme.label} companies`);

				theme.companies.forEach((company) => {
					const button = document.createElement("button");
					button.type = "button";
					button.className = "m-impacts-themes__company";
					button.textContent = company.label;
					button.addEventListener("click", () => {
						select(company === selected ? null : company);
					});
					scroller.append(button);
					themeCompanyButtons.push({ button, company, themeSlug: theme.slug });
				});

				panel.append(scroller);
				panelsWrap.append(panel);
				themePanels.set(theme.slug, panel);
			});

			wireTablistKeys(themeTabButtons, (tab) => {
				setActiveTheme(tab.dataset.theme);
				tab.scrollIntoView({ block: "nearest", inline: "nearest" });
			});

			themesRoot.append(tablist, panelsWrap);
			setActiveTheme(activeThemeSlug);
		}

		// The company list: one group per theme, in its colour (mobile drawer).
		function fillCompanyList() {
			companyList.innerHTML = "";
			themesModel.forEach((theme) => {
				const group = document.createElement("section");
				group.className = "m-companylist__theme";
				group.style.setProperty("--m-theme-color", `var(${THEME_COLOR_VARS[theme.slug] || "--color-white"})`);
				const title = document.createElement("h3");
				title.className = "m-companylist__title";
				title.textContent = theme.label;
				const chips = document.createElement("div");
				chips.className = "m-companylist__chips";
				theme.companies.forEach((company) => {
					const chip = document.createElement("button");
					chip.type = "button";
					chip.className = "m-companylist__chip";
					chip.classList.toggle("is-selected", company === selected);
					chip.setAttribute("aria-pressed", String(company === selected));
					chip.textContent = company.label;
					chip.addEventListener("click", () => {
						select(company === selected ? null : company);
						drawers.set(null);
					});
					chips.append(chip);
				});
				group.append(title, chips);
				companyList.append(group);
			});
		}

		fillInfo();
		focus(false);
		// The first build has no avoided data: it can't carve yet.
		impacts.ready.then(() => {
			select(selected, false);
		});
		onResize(pan.viewport, () => {
			if (wideMedia.matches && drawers.open()) {
				drawers.set(null);
			}
			syncThemeButtons();
			chart = impacts.explore(svg, { company: selected });
			pan.apply(false);
		});

		return {
			closeDrawer: () => drawers.set(null)
		};
	}

	// --- Desktop lightbulb tooltip (visible on Chapter 3 walk & explorer)

	function setupTechImpactsTooltip() {
		const el = document.querySelector(".tech_impacts_tooltip");
		const button = el?.querySelector("button");
		const zones = [...document.querySelectorAll("[data-m-impacts-tooltip-zone]")];
		if (!el || !button || !zones.length) {
			return;
		}
		const close = () => {
			el.classList.remove("is-open");
			button.setAttribute("aria-expanded", "false");
		};
		button.addEventListener("click", (event) => {
			event.stopPropagation();
			const isOpen = el.classList.toggle("is-open");
			button.setAttribute("aria-expanded", String(isOpen));
		});
		document.addEventListener("click", (event) => {
			if (el.classList.contains("is-open") && !el.contains(event.target)) {
				close();
			}
		});

		const update = () => {
			const middle = window.innerHeight / 2;
			const active = zones.some((zone) => {
				const { top, bottom } = zone.getBoundingClientRect();
				return top <= middle && bottom > middle;
			});
			el.classList.toggle("is-visible", active);
			if (!active) {
				close();
			}
		};
		let rafPending = false;
		window.addEventListener("scroll", () => {
			if (rafPending) {
				return;
			}
			rafPending = true;
			requestAnimationFrame(() => {
				rafPending = false;
				update();
			});
		}, { passive: true });
		window.addEventListener("resize", update);
		update();
	}

	// --- Chapter bar
	//
	// Top navigation bar: on <= 900px, one collapsible segment per chapter /
	// explore section with the active one expanded; on > 900px, full-width bar
	// with a 2px white scroll-progress bar synced to each segment directly
	// beneath ul.bottom-sticky-nav__list.

	function setupChapterBar(mobileSections) {
		const nav = document.querySelector(".bottom-sticky-nav");
		if (!nav) {
			return;
		}
		nav.classList.add("is-visible");
		const list = nav.querySelector(".bottom-sticky-nav__list");
		const progressEl = nav.querySelector(".bottom-sticky-nav__progress");
		const label = nav.querySelector(".bottom-sticky-nav__item--label");
		if (label) {
			label.dataset.navGroup = "intro";
			label.setAttribute("role", "button");
			label.tabIndex = 0;
		}
		const items = [...nav.querySelectorAll("[data-nav-group]")];
		const allBlocks = [...document.querySelectorAll("#m-app [data-chapter]")];
		const swiperByEl = new Map(mobileSections.sections.map(({ el, swiper }) => [el, swiper]));
		const visibleBlocks = () => allBlocks.filter((el) => el.offsetHeight > 0);

		let listWidth = 0;
		const segmentBounds = new Map();

		function measureSegments() {
			if (!list) {
				return;
			}
			const listRect = list.getBoundingClientRect();
			listWidth = listRect.width;
			segmentBounds.clear();
			items.forEach((item) => {
				const li = item.closest("li") || item;
				const rect = li.getBoundingClientRect();
				segmentBounds.set(item.dataset.navGroup, {
					left: rect.left - listRect.left,
					width: rect.width
				});
			});
		}

		// Maps the current slide / scroll position into a 0..1 fraction of the nav
		// bar width, synced to the bounds of each chapter's own nav segment.
		function computeNavProgress() {
			const blocks = visibleBlocks();
			if (!progressEl || !listWidth || !blocks.length) {
				return 0;
			}

			const vh = Math.max(window.innerHeight, 1);
			const scrollY = window.scrollY;
			const maxScroll = Math.max(document.documentElement.scrollHeight - vh, 0);

			const meta = blocks.map((el, idx) => {
				const top = el.getBoundingClientRect().top + scrollY;
				const swiper = swiperByEl.get(el) || null;
				const freeze = el.hasAttribute("data-progress-freeze");
				const units = swiper
					? Math.max(1, swiper.slides.length)
					: idx === blocks.length - 1
						? Math.max(1, Math.max(maxScroll - top, 0) / vh)
						: Math.max(1, el.offsetHeight / vh);
				return { el, chapter: el.dataset.chapter, top, swiper, units, offset: 0, freeze };
			});

			// Frozen side-journey sections must not alter the slide count or scale of
			// their parent chapter's progress segment.
			const chapterTotals = new Map();
			meta.forEach((entry) => {
				if (entry.freeze) {
					return;
				}
				const prev = chapterTotals.get(entry.chapter) || 0;
				entry.offset = prev;
				chapterTotals.set(entry.chapter, prev + entry.units);
			});

			const navPos = (entry, localUnits) => {
				const seg = segmentBounds.get(entry.chapter);
				const total = chapterTotals.get(entry.chapter) || 1;
				if (!seg) {
					return 0;
				}
				const frac = Math.min(Math.max((entry.offset + localUnits) / total, 0), 1);
				return Math.min(Math.max((seg.left + seg.width * frac) / listWidth, 0), 1);
			};

			const currentPosFor = (entry, useScrollForFree) => {
				if (entry.freeze) {
					const idx = meta.indexOf(entry);
					for (let j = idx - 1; j >= 0; j--) {
						if (!meta[j].freeze) {
							return currentPosFor(meta[j], false);
						}
					}
					return 0;
				}
				if (entry.swiper) {
					return navPos(entry, entry.swiper.activeIndex);
				}
				if (!useScrollForFree) {
					return navPos(entry, 0);
				}
				const span = Math.max(maxScroll - entry.top, 0);
				const frac = span > 0 ? Math.min(Math.max((scrollY - entry.top) / span, 0), 1) : 1;
				return navPos(entry, frac * entry.units);
			};

			if (scrollY <= meta[0].top) {
				return currentPosFor(meta[0], true);
			}

			const last = meta[meta.length - 1];
			if (scrollY >= last.top) {
				return currentPosFor(last, true);
			}

			for (let i = 0; i < meta.length - 1; i++) {
				const a = meta[i];
				const b = meta[i + 1];
				if (scrollY >= a.top && scrollY < b.top) {
					const posA = currentPosFor(a, false);
					// Hold strictly frozen while resting on a [data-progress-freeze] block.
					if (a.freeze && Math.abs(scrollY - a.top) <= 2) {
						return posA;
					}
					const span = Math.max(b.top - a.top, 1);
					const t = Math.min(Math.max((scrollY - a.top) / span, 0), 1);
					// For a non-final free-scrolling block (e.g. desktop closing
					// transition), interpolate linearly from its start (0) to the
					// next block's start so scroll progress isn't double-counted.
					const posB = currentPosFor(b, false);
					return posA + (posB - posA) * t;
				}
			}

			return 0;
		}

		// The chapter on screen: whichever block covers the middle of the viewport.
		let current = null;
		function update() {
			const blocks = visibleBlocks();
			const middle = window.innerHeight / 2;
			const block = blocks.find((el) => {
				const { top, bottom } = el.getBoundingClientRect();
				return top <= middle && bottom > middle;
			});
			const chapter = block ? block.dataset.chapter : current;
			if (chapter !== current) {
				current = chapter;
				items.forEach((item) => item.classList.toggle("is-active", item.dataset.navGroup === chapter));
			}

			if (progressEl && listWidth > 0) {
				progressEl.style.setProperty("--nav-progress", computeNavProgress().toFixed(5));
			}
		}

		let rafPending = false;
		const scheduleUpdate = () => {
			if (rafPending) {
				return;
			}
			rafPending = true;
			requestAnimationFrame(() => {
				rafPending = false;
				update();
			});
		};

		window.addEventListener("scroll", scheduleUpdate, { passive: true });
		window.addEventListener("resize", () => {
			measureSegments();
			update();
		});
		if (document.fonts?.ready) {
			document.fonts.ready.then(() => {
				measureSegments();
				update();
			});
		}
		mobileSections.sections.forEach(({ swiper }) => {
			swiper.on("slideChange", scheduleUpdate);
		});

		measureSegments();
		update();

		items.forEach((item) => {
			const go = (event) => {
				event.preventDefault();
				jumpToChapter(mobileSections, item.dataset.navGroup);
			};
			item.addEventListener("click", go);
			item.addEventListener("keydown", (event) => {
				if (event.key === "Enter" || event.key === " ") {
					go(event);
				}
			});
		});

		return { update: scheduleUpdate };
	}

	// --- Desktop-only hybrid closing transition -----------------------------
	//
	// On wide landscape screens (with motion enabled), .m-closing steps through
	// closing.line1-line3 over one shared fixed night-sky canvas that builds in
	// star density and bottom glow per slide, then hands off seamlessly into
	// free-scrolling #closing-transition (line 4 -> frame crossfade -> hard cut
	// into scroll-scrubbed closing-video-opt-v1.mp4 -> var(--color-emissions)
	// crossfade in #conclusion -> .m-methodology).
	// Phones, portrait tablets, and prefers-reduced-motion keep the 4-slide
	// static-frame .m-closing and mobile Conclusion unchanged.

	function setupDesktopClosingTransition(mobileSections, onModeChange) {
		const closingSwiperSection = document.querySelector(".m-closing");
		const closingSwiperEntry = mobileSections.sections.find(({ el }) => el === closingSwiperSection);
		const closingSwiper = closingSwiperEntry?.swiper;
		const closingWrapper = closingSwiperSection?.querySelector(".swiper-wrapper");
		const slide4El = closingSwiperSection?.querySelector("[data-m-closing-slide4]");
		const closingDesktopEl = document.getElementById("closing-transition");
		const pinEl = closingDesktopEl?.querySelector(".closing-transition__pin");
		const canvasEl = closingDesktopEl?.querySelector(".closing-transition__sky");
		const frameEl = closingDesktopEl?.querySelector(".closing-transition__frame");
		const videoEl = closingDesktopEl?.querySelector(".closing-transition__video");
		const line4El = closingDesktopEl?.querySelector(".closing-transition__line--4");
		const ackSectionEl = document.querySelector("#conclusion .acknowledgements-intro");
		const ackPinEl = ackSectionEl?.querySelector(".acknowledgements-intro__pin");
		const ackBgEl = ackSectionEl?.querySelector(".acknowledgements-intro__bg");
		const ackBodyEl = ackSectionEl?.querySelector(".acknowledgements-intro__body");

		if (!closingSwiperSection || !closingSwiper || !closingWrapper || !slide4El || !closingDesktopEl || !pinEl || !ackSectionEl) {
			return null;
		}

		const desktopMedia = matchMedia("(min-width: 901px) and (min-aspect-ratio: 1/1)");
		const motionMedia = matchMedia("(prefers-reduced-motion: no-preference)");
		const canRunDesktop = () => desktopMedia.matches && motionMedia.matches && Boolean(window.gsap && window.ScrollTrigger);

		const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
		const lerp = (a, b, t) => a + (b - a) * t;
		const windowProgress = (p, [start, end]) => (end <= start ? (p >= end ? 1 : 0) : clamp01((p - start) / (end - start)));
		const setPinOpacity = (el, opacity) => {
			if (!el) {
				return;
			}
			const o = clamp01(opacity);
			el.style.opacity = String(o);
			el.style.visibility = o <= 0.001 ? "hidden" : "visible";
		};

		// Exact gradient stops from root main.js: FROM matches night-sky-bg-static.html,
		// TO matches frame 0 of closing-video-opt-v1.mp4.
		const CT_SKY_FROM = [[0, [4, 5, 10]], [0.55, [5, 5, 6]], [1, [11, 16, 32]]];
		const CT_SKY_TO = [
			[0, [15, 22, 29]],
			[0.25, [16, 26, 36]],
			[0.5, [17, 33, 54]],
			[0.7, [23, 51, 78]],
			[0.85, [43, 79, 117]],
			[1, [74, 113, 157]]
		];

		// Per-slide sky convergence for .m-closing slides 1-3 (closing.line1-line3).
		const SLIDE_SKY_T = [0.2, 0.46, 0.72];
		const CT_HANDOFF_SKY_T = 0.78;

		// Free-scroll #closing-transition runway: 640vh min-height = 100vh viewport
		// + 540vh scroll range from "top top" to "bottom bottom".
		const CT_LINE4_HOLD_VH = 48;
		const CT_LINE4_OUT_END_VH = 84;
		const CT_CROSSFADE_END_VH = 132; // 48vh frame crossfade (matches root)
		const CT_VIDEO_VH = 360; // 360vh video scrub (matches root)
		const CT_EXIT_VH = 48; // 48vh tail under var(--color-emissions) cover
		const CT_TOTAL_VH = CT_CROSSFADE_END_VH + CT_VIDEO_VH + CT_EXIT_VH; // 540

		// Acknowledgements intro overlap (identical to root main.js).
		const AI_TOTAL_VH = 384;
		const AI_BG_IN = [0, 56 / AI_TOTAL_VH];
		const AI_BODY_IN = [164 / AI_TOTAL_VH, 212 / AI_TOTAL_VH];
		const AI_BODY_OUT = [284 / AI_TOTAL_VH, 336 / AI_TOTAL_VH];
		const AI_PIN_OUT = [336 / AI_TOTAL_VH, 1];

		let active = false;
		let ctx = canvasEl ? canvasEl.getContext("2d") : null;
		let canvasW = 0;
		let canvasH = 0;
		let stars = [];
		let skyRaf = 0;

		const carouselSky = { t: 0 };
		let carouselSkyTween = null;
		let slide0Entered = false;
		let entryT = 0;
		let handoffT = 0;
		let freeProgress = 0;
		let currentSkyT = 0;
		let isVideoPhase = false;
		let lastPhase2Progress = 0;
		let ackIsFuel = false;
		let triggers = [];

		function ensureVideo() {
			if (videoEl && !videoEl.src) {
				videoEl.src = "closing-video-opt-v1.mp4";
			}
		}

		if (videoEl) {
			videoEl.addEventListener("loadedmetadata", () => {
				if (isVideoPhase && isFinite(videoEl.duration) && videoEl.duration > 0) {
					videoEl.currentTime = lastPhase2Progress * videoEl.duration;
				} else {
					videoEl.currentTime = 0.01;
				}
			});
		}

		function buildStars(width, height) {
			const rand = (a, b) => Math.random() * (b - a) + a;
			const total = Math.max(900, Math.round((width * height) / 230));
			const opening = Math.max(160, Math.round((width * height) / 6000));
			const list = [];
			for (let i = 0; i < total; i++) {
				const early = i < opening;
				const size = early
					? (Math.random() < 0.78 ? 1 : Math.random() < 0.96 ? 2 : 3)
					: (Math.random() < 0.84 ? 1 : Math.random() < 0.97 ? 2 : 3);
				const tint = Math.random() < 0.25 ? "255,241,221" : Math.random() < 0.5 ? "209,224,255" : "255,255,255";
				list.push({
					x: Math.random() * width,
					y: Math.random() * height,
					size,
					tint,
					baseAlpha: early ? (size === 1 ? rand(0.3, 0.6) : rand(0.5, 0.85)) : rand(0.35, 1),
					appearAt: early ? 0 : Math.pow(Math.random(), 0.55) * 0.78,
					phase: rand(0, Math.PI * 2),
					speed: rand(0.6, 1.5),
					amplitude: rand(0.08, 0.2)
				});
			}
			return list;
		}

		function resizeCanvas() {
			if (!active || !canvasEl || !ctx) {
				return;
			}
			const width = window.innerWidth;
			const height = window.innerHeight;
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			canvasEl.width = Math.round(width * dpr);
			canvasEl.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			canvasW = width;
			canvasH = height;
			stars = buildStars(width, height);
		}

		function drawSky(time) {
			skyRaf = 0;
			if (!active || !ctx || !canvasW || !canvasH || isVideoPhase || pinEl.style.visibility === "hidden") {
				return;
			}
			const skyT = clamp01(currentSkyT);
			const mix = (c1, c2, t) => `rgb(${c1.map((v, i) => Math.round(lerp(v, c2[i], t))).join(",")})`;
			const grad = ctx.createLinearGradient(0, 0, 0, canvasH);
			for (let i = 0; i < CT_SKY_TO.length; i++) {
				const stop = CT_SKY_TO[i][0];
				let fromColor = CT_SKY_FROM[0][1];
				for (let j = 0; j < CT_SKY_FROM.length - 1; j++) {
					if (stop >= CT_SKY_FROM[j][0] && stop <= CT_SKY_FROM[j + 1][0]) {
						const t = (stop - CT_SKY_FROM[j][0]) / (CT_SKY_FROM[j + 1][0] - CT_SKY_FROM[j][0]);
						fromColor = CT_SKY_FROM[j][1].map((v, k) => lerp(v, CT_SKY_FROM[j + 1][1][k], t));
						break;
					}
				}
				grad.addColorStop(stop, mix(fromColor, CT_SKY_TO[i][1], skyT));
			}
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, canvasW, canvasH);

			for (const star of stars) {
				const life = star.appearAt === 0 ? 1 : windowProgress(skyT, [star.appearAt, Math.min(1, star.appearAt + 0.22)]);
				if (life <= 0.01) {
					continue;
				}
				const twinkle = Math.sin(time * 0.001 * star.speed + star.phase) * star.amplitude;
				const alpha = clamp01((star.baseAlpha + twinkle) * life);
				if (alpha < 0.02) {
					continue;
				}
				ctx.fillStyle = `rgba(${star.tint},${alpha.toFixed(3)})`;
				ctx.fillRect(star.x, star.y, star.size, star.size);
				if (star.size >= 2) {
					ctx.fillStyle = `rgba(${star.tint},${(alpha * 0.14).toFixed(3)})`;
					ctx.fillRect(star.x - 1, star.y - 1, star.size + 2, star.size + 2);
				}
			}

			skyRaf = requestAnimationFrame(drawSky);
		}

		function syncSkyLoop(shouldRun) {
			if (shouldRun && !skyRaf) {
				skyRaf = requestAnimationFrame(drawSky);
			} else if (!shouldRun && skyRaf) {
				cancelAnimationFrame(skyRaf);
				skyRaf = 0;
			}
		}

		function setVideoPhase(next) {
			if (isVideoPhase === next) {
				return;
			}
			isVideoPhase = next;
			pinEl.classList.toggle("is-video-phase", next);
		}

		function tweenCarouselSky(target, animate) {
			carouselSkyTween?.kill();
			if (!animate || !window.gsap) {
				carouselSky.t = target;
				renderClosingState();
				return;
			}
			carouselSkyTween = gsap.to(carouselSky, {
				t: target,
				duration: 0.85,
				ease: "sine.inOut",
				onUpdate: renderClosingState
			});
		}

		function renderClosingState() {
			if (!active) {
				return;
			}
			const scrolledVh = freeProgress * CT_TOTAL_VH;
			const enteringVideo = scrolledVh > CT_CROSSFADE_END_VH;

			// Seamless skyT across .m-closing slides -> 100vh handoff -> line 4 fade-out.
			if (scrolledVh > 0.01) {
				currentSkyT = lerp(CT_HANDOFF_SKY_T, 1, clamp01(scrolledVh / CT_LINE4_OUT_END_VH));
			} else if (handoffT > 0) {
				currentSkyT = lerp(carouselSky.t, CT_HANDOFF_SKY_T, handoffT);
			} else {
				currentSkyT = carouselSky.t;
			}

			// closing.line4 fades in during the second half of the handoff from
			// closing.line3 so it's legible right as free-scroll begins, then fades
			// out before the frame crossfade.
			const line4In = windowProgress(handoffT, [0.45, 0.95]);
			const line4Out = windowProgress(scrolledVh, [CT_LINE4_HOLD_VH, CT_LINE4_OUT_END_VH]);
			if (line4El) {
				line4El.style.opacity = String(enteringVideo ? 0 : line4In * (1 - line4Out));
			}

			const crossfade = enteringVideo ? 1 : windowProgress(scrolledVh, [CT_LINE4_OUT_END_VH, CT_CROSSFADE_END_VH]);
			if (frameEl) {
				frameEl.style.opacity = String(crossfade);
			}

			setVideoPhase(enteringVideo);

			if (enteringVideo) {
				lastPhase2Progress = clamp01((scrolledVh - CT_CROSSFADE_END_VH) / CT_VIDEO_VH);
				if (videoEl && isFinite(videoEl.duration) && videoEl.duration > 0) {
					videoEl.currentTime = lastPhase2Progress * videoEl.duration;
				}
			}

			const exitT = clamp01((scrolledVh - (CT_TOTAL_VH - CT_EXIT_VH)) / CT_EXIT_VH);
			const pinOpacity = entryT * (exitT >= 0.95 ? 0 : 1);
			setPinOpacity(pinEl, pinOpacity);
			syncSkyLoop(pinOpacity > 0.001 && !isVideoPhase);
		}

		function setAckFuel(isFuel) {
			if (ackIsFuel === isFuel) {
				return;
			}
			ackIsFuel = isFuel;
			ackSectionEl.classList.toggle("is-fuel", isFuel);
		}

		function drawAckIntro(progress) {
			if (!active) {
				return;
			}
			const bgAmt = windowProgress(progress, AI_BG_IN);
			if (ackBgEl) {
				ackBgEl.style.opacity = String(bgAmt);
			}
			setAckFuel(bgAmt >= 0.99);
			setPinOpacity(ackPinEl, bgAmt * (1 - windowProgress(progress, AI_PIN_OUT)));
			if (ackBodyEl) {
				const inAmt = windowProgress(progress, AI_BODY_IN);
				const outAmt = windowProgress(progress, AI_BODY_OUT);
				ackBodyEl.style.opacity = String(inAmt * (1 - outAmt));
			}
		}

		closingSwiper.on("slideChange", () => {
			if (!active) {
				return;
			}
			const idx = Math.min(closingSwiper.activeIndex, SLIDE_SKY_T.length - 1);
			slide0Entered = true;
			tweenCarouselSky(SLIDE_SKY_T[idx], true);
		});

		function mountDesktop() {
			if (active) {
				return;
			}
			active = true;
			document.documentElement.classList.add("v2-closing-desktop");

			// Remove slide 4 (closing.line4) from the Swiper on desktop so
			// Swiper's own isEnd fires after closing.line3 and hands off cleanly
			// into #closing-transition.
			if (slide4El.parentNode === closingWrapper) {
				slide4El.remove();
				if (closingSwiper.activeIndex > 2) {
					closingSwiper.slideTo(2, 0);
				}
				closingSwiper.update();
			}

			resizeCanvas();
			const idx = Math.min(closingSwiper.activeIndex, SLIDE_SKY_T.length - 1);
			carouselSky.t = idx === 0 ? 0 : SLIDE_SKY_T[idx];
			slide0Entered = idx > 0;
			isVideoPhase = false;
			pinEl.classList.remove("is-video-phase");

			// Trigger A: entry fade-in from #explore-impacts (0 -> 0.5) and
			// seamless 100vh handoff from closing.line3 to closing.line4 (0.5 -> 1).
			const entryHandoffST = ScrollTrigger.create({
				trigger: closingSwiperSection,
				start: "top bottom",
				end: "bottom top",
				invalidateOnRefresh: true,
				onUpdate: (self) => {
					const p = self.progress;
					entryT = clamp01(p * 2);
					handoffT = clamp01((p - 0.5) * 2);
					if (entryT >= 0.4) {
						ensureVideo();
					}
					if (entryT <= 0.01) {
						slide0Entered = false;
						if (closingSwiper.activeIndex === 0) {
							tweenCarouselSky(0, false);
						}
						if (ackPinEl && ackPinEl.style.visibility !== "hidden") {
							drawAckIntro(0);
						}
					} else if (!slide0Entered && entryT >= 0.5 && closingSwiper.activeIndex === 0) {
						slide0Entered = true;
						tweenCarouselSky(SLIDE_SKY_T[0], true);
					}
					renderClosingState();
				},
				onRefresh: (self) => {
					const p = self.progress;
					entryT = clamp01(p * 2);
					handoffT = clamp01((p - 0.5) * 2);
					if (entryT >= 0.4) {
						ensureVideo();
					}
					if (entryT >= 0.5 && closingSwiper.activeIndex === 0 && !slide0Entered) {
						slide0Entered = true;
						carouselSky.t = SLIDE_SKY_T[0];
					}
					renderClosingState();
				}
			});

			// Trigger B: free-scrolling #closing-transition scrub (line 4 hold/out ->
			// frame crossfade -> video scrub -> exit tail).
			const freeScrubST = ScrollTrigger.create({
				trigger: closingDesktopEl,
				start: "top top",
				end: "bottom bottom",
				scrub: 0.5,
				invalidateOnRefresh: true,
				onUpdate: (self) => {
					freeProgress = self.progress;
					renderClosingState();
				},
				onRefresh: (self) => {
					freeProgress = self.progress;
					renderClosingState();
				}
			});

			// Trigger C: var(--color-emissions) crossfade over held last video frame.
			const ackST = ScrollTrigger.create({
				trigger: ackSectionEl,
				start: () => `top bottom+=${window.innerHeight * 0.64}px`,
				end: "bottom bottom",
				scrub: 0.5,
				invalidateOnRefresh: true,
				onUpdate: (self) => drawAckIntro(self.progress),
				onRefresh: (self) => drawAckIntro(self.progress)
			});

			triggers = [entryHandoffST, freeScrubST, ackST];
			ScrollTrigger.refresh();
			onModeChange?.();
		}

		function unmountDesktop() {
			if (!active) {
				return;
			}
			active = false;
			triggers.forEach((st) => st.kill());
			triggers = [];
			carouselSkyTween?.kill();
			syncSkyLoop(false);
			setVideoPhase(false);
			setAckFuel(false);
			setPinOpacity(pinEl, 0);
			setPinOpacity(ackPinEl, 0);
			if (frameEl) frameEl.style.opacity = "";
			if (line4El) line4El.style.opacity = "";
			if (ackBgEl) ackBgEl.style.opacity = "";
			if (ackBodyEl) ackBodyEl.style.opacity = "";

			document.documentElement.classList.remove("v2-closing-desktop");

			if (slide4El.parentNode !== closingWrapper) {
				closingWrapper.appendChild(slide4El);
				closingSwiper.update();
			}
			onModeChange?.();
		}

		const syncMode = () => {
			if (canRunDesktop()) {
				mountDesktop();
			} else {
				unmountDesktop();
			}
		};

		let resizeTimer = null;
		window.addEventListener("resize", () => {
			if (!active) {
				return;
			}
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(() => {
				resizeCanvas();
				if (window.ScrollTrigger) {
					ScrollTrigger.refresh();
				}
			}, 150);
		}, { passive: true });

		desktopMedia.addEventListener("change", syncMode);
		motionMedia.addEventListener("change", syncMode);
		syncMode();

		return {
			isActive: () => active,
			jumpToConclusion() {
				if (!active) {
					return false;
				}
				explorers.forEach((explorer) => explorer?.closeDrawer());
				// Position .m-closing on slide 3 (closing.line3) and preload the
				// video so scrolling upward from Conclusion reverses seamlessly.
				closingSwiper.slideTo(Math.max(closingSwiper.slides.length - 1, 0), 0);
				carouselSkyTween?.kill();
				carouselSky.t = SLIDE_SKY_T[SLIDE_SKY_T.length - 1];
				slide0Entered = true;
				ensureVideo();
				const ackTop = ackSectionEl.getBoundingClientRect().top + window.scrollY;
				mobileSections.scrollToY(ackTop + window.innerHeight * 0.84);
				return true;
			}
		};
	}

	// Lands on the first screen of a chapter: its first visible section, rewound
	// to its first slide.
	function jumpToChapter(mobileSections, chapter) {
		const index = mobileSections.sections.findIndex(({ el }) => el.offsetHeight > 0 && el.dataset.chapter === chapter);
		if (index !== -1) {
			jumpToSection(mobileSections, index);
		}
	}

	function jumpToSection(mobileSections, index) {
		explorers.forEach((explorer) => explorer?.closeDrawer()); // a drawer locks the page
		mobileSections.sections[index].swiper.slideTo(0, 0);
		mobileSections.scrollToSection(index);
	}

	let siteCopy = null;
	let explorers = [];

	function init(ctx) {
		siteCopy = ctx.siteCopy;
		fillThemes(ctx.themesModel || []);

		const narrative = setupNarrative(ctx.chapter1?.narrative);
		const finale = setupPortfolioFinale(ctx.portfolioFinale);
		const walk = setupImpactsWalk(ctx.impacts);
		let aiGrowth = null;
		const onSlide = (animate) => (swiper) => {
			syncSlideState(swiper);
			[narrative, finale, walk, aiGrowth].forEach((scene) => {
				if (scene?.owns(swiper)) {
					scene.show(swiper, animate);
				}
			});
		};

		const mobileSections = MobileSections.init({
			swiperOptions: {
				on: {
					init: onSlide(false),
					slideChange: onSlide(true)
				}
			},
			onScrollEnd: (detail) => {
				aiGrowth?.handleScrollEnd?.(detail);
			}
		});
		explorers = [
			setupExplore(ctx.chapter1?.explore, mobileSections),
			setupCompanyExplore(ctx.impacts, ctx.themesModel || [], mobileSections)
		];

		const chapterBar = setupChapterBar(mobileSections);
		aiGrowth = setupAiGrowth(ctx.aiGrowth, mobileSections, chapterBar);
		setupExploreCtaSlide(mobileSections, () => chapterBar?.update());
		const desktopClosing = setupDesktopClosingTransition(mobileSections, () => chapterBar?.update());
		setupTechImpactsTooltip();
		document.querySelector("[data-m-hero-scroll]")?.addEventListener("click", () => {
			mobileSections.sections[0]?.swiper?.slideNext();
		});
		document.querySelectorAll("[data-m-explore-next]").forEach((button) => {
			button.addEventListener("click", () => {
				if (mobileSections.isLocked()) {
					return;
				}
				const sectionEl = button.closest(".outer-swiper, .split-section");
				const section = mobileSections.sections.find(({ el }) => el === sectionEl);
				section?.swiper?.slideNext();
			});
		});
		// In-page links (chapter cards, the "Conclusion" link inside the nav
		// note copy) name desktop section ids; each maps to the mobile section
		// carrying the same data-m-anchor (or the desktop free-scrolling
		// #conclusion when active).
		document.querySelector("#m-app")?.addEventListener("click", (event) => {
			const link = event.target.closest("a[href^='#']");
			const hash = link ? link.getAttribute("href").slice(1) : "";
			if (hash === "conclusion" && desktopClosing?.isActive()) {
				event.preventDefault();
				desktopClosing.jumpToConclusion();
				return;
			}
			const index = hash
				? mobileSections.sections.findIndex(({ el }) => el.offsetHeight > 0 && el.dataset.mAnchor === hash)
				: -1;
			if (index === -1) {
				return;
			}
			event.preventDefault();
			jumpToSection(mobileSections, index);
		});

		window.mobileSections = mobileSections;
		return mobileSections;
	}

	window.MobileSite = { init };
})();
