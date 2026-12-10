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
		const previewSvg = document.querySelector("[data-m-explore-preview]");
		if (previewSvg) {
			const previewCopy = previewSvg.closest(".m-explore-preview")?.querySelector(".m-explore-preview__copy");
			const syncPreviewA11y = () => previewCopy?.setAttribute("aria-hidden", String(wideMedia.matches));
			const buildPreview = () => {
				syncPreviewA11y();
				build(previewSvg, { interactive: false, idPrefix: "mx-preview-" });
			};
			buildPreview();
			onResize(previewSvg.parentElement, buildPreview);
		}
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

		const defaultCompany = selected;
		const previewRoot = document.querySelector("[data-m-impacts-preview]");
		const previewSvg = previewRoot?.querySelector("[data-m-impacts-preview-chart]");
		const previewSidebar = previewRoot?.querySelector("[data-m-impacts-preview-sidebar]");
		const previewThemes = previewRoot?.querySelector("[data-m-impacts-preview-themes]");
		const previewCopy = previewRoot?.querySelector(".m-explore-preview__copy");
		const liveSidebar = root.querySelector("[data-m-impacts-sidebar]");

		function syncPreviewA11y() {
			previewCopy?.setAttribute("aria-hidden", String(wideMedia.matches));
		}

		function cloneIntoPreview(source, target) {
			if (!source || !target) {
				return;
			}
			target.innerHTML = "";
			const clone = source.cloneNode(true);
			clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
			clone.querySelectorAll("[aria-labelledby]").forEach((el) => el.removeAttribute("aria-labelledby"));
			clone.querySelectorAll("[onclick]").forEach((el) => el.removeAttribute("onclick"));
			clone.querySelectorAll("details[name]").forEach((el) => el.removeAttribute("name"));
			clone.querySelectorAll("a, button, summary, input, select, textarea, [tabindex]").forEach((el) => {
				el.setAttribute("tabindex", "-1");
			});
			target.append(...clone.childNodes);
		}

		function syncPreviewSidebar() {
			cloneIntoPreview(liveSidebar, previewSidebar);
			cloneIntoPreview(themesRoot, previewThemes);
			const stageColor = root.style.getPropertyValue("--m-stage-color");
			if (stageColor && previewRoot) {
				previewRoot.style.setProperty("--m-stage-color", stageColor);
			}
		}

		function buildPreviewChart() {
			syncPreviewA11y();
			if (previewSvg) {
				impacts.explore(previewSvg, { company: defaultCompany, idPrefix: "mi-preview-" });
			}
		}

		fillInfo();
		focus(false);
		syncPreviewSidebar();
		buildPreviewChart();
		// The first build has no avoided data: it can't carve yet.
		impacts.ready.then(() => {
			select(selected, false);
			syncPreviewSidebar();
			buildPreviewChart();
		});
		if (previewSvg) {
			onResize(previewSvg.parentElement, buildPreviewChart);
		}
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
				const units = swiper
					? Math.max(1, swiper.slides.length)
					: idx === blocks.length - 1
						? Math.max(1, Math.max(maxScroll - top, 0) / vh)
						: Math.max(1, el.offsetHeight / vh);
				return { el, chapter: el.dataset.chapter, top, swiper, units, offset: 0 };
			});

			const chapterTotals = new Map();
			meta.forEach((entry) => {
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
					const span = Math.max(b.top - a.top, 1);
					const t = Math.min(Math.max((scrollY - a.top) / span, 0), 1);
					// For a non-final free-scrolling block (e.g. desktop closing
					// transition), interpolate linearly from its start (0) to the
					// next block's start so scroll progress isn't double-counted.
					const posA = currentPosFor(a, false);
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
		const onSlide = (animate) => (swiper) => {
			syncSlideState(swiper);
			[narrative, finale, walk].forEach((scene) => {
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
			}
		});
		explorers = [
			setupExplore(ctx.chapter1?.explore, mobileSections),
			setupCompanyExplore(ctx.impacts, ctx.themesModel || [], mobileSections)
		];

		const chapterBar = setupChapterBar(mobileSections);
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
