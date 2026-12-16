<script>
	import SlettKnap from '$lib/SlettKnap.svelte';
	import { app, persist, markDirty, uid, closeEditor, insertSectionsFromTemplate, erSkriftlesningKilde } from '$lib/store.svelte.js';
	import { mdi } from '$lib/mdi.js';
	import { confirmBox, chooseSectionsModal, prompt, velgTeksterModal, skriftBokstav,  } from '$lib/modal.svelte.js';
	import { nlDate } from '$lib/export.js';
	import { saveCurrent } from '$lib/fileio.svelte.js';
	import Item from './Item.svelte';
	import { flipOver } from './flip.js';

	const isElectron = typeof window !== 'undefined' && !!window.liturgi?.isElectron;

	const o = $derived(app.current);

	/* drag-and-drop: egen HTML5-implementasjon. si/ii bæres i dataTransfer slik at
	   drop alltid leser ferske verdier (unngår stale state mellom dragstart og drop). */
	let dragOver = $state(null); // {si, ii}
	let draggable = $state(false); // per-ledd: satt til true ved mousedown i leddhodet

	function onDragStart(e, si, ii) {
		e.dataTransfer.effectAllowed = 'move';
		e.dataTransfer.setData('text/plain', JSON.stringify({ si, ii }));
		window.__dsLog?.push('onDragStart si=' + si + ' ii=' + ii);
	}
	function onDragOver(e, si, ii) {
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		// linje-markør: over/under midten bestemmer OM leddet (før) eller ETTER
		const r = e.currentTarget.getBoundingClientRect();
		dragOver = { si, ii, før: e.clientY < r.top + r.height / 2 };
	}
	function onDrop(e, si, ii) {
		e.preventDefault();
		try {
			const from = JSON.parse(e.dataTransfer.getData('text/plain'));
			const mål = dragOver ?? { si, ii, før: true };
			// samme posisjon? (samme seksjon og allerede rett før/etter målet)
			sammePosisjon: if (!(from.si === mål.si && from.ii === mål.ii && mål.før) &&
				!(from.si === mål.si && from.ii === mål.ii - 1 && !mål.før)) {
				// innsettingsindeks: før = ii, etter = ii + 1
				let target = mål.før ? ii : ii + 1;
				if (from.si === mål.si && from.ii < target) target--;
				// FLIP før splicene: leddene glir på plass (flip.js — keyed each
				// med stabile id-er, men {#if}-wrappern utelukker animate:flip)
				flipOver('.dnd-wrap');
				const [moved] = o.sections[from.si].items.splice(from.ii, 1);
				o.sections[mål.si].items.splice(target, 0, moved);
				markDirty();
			}
		} catch { /* ugyldig data — ignorer */ }
		dragOver = null;
	}
	function onDragEnd() {
		dragOver = null;
	}

	const harDelGrupper = $derived(!!(app.current?.sections ?? []).some((s) => s.delGruppe));


	function addItem(si) {
		prompt('Nytt ledd', 'Tittel på leddet', (title) => {
			o.sections[si].items.push({
				id: uid(), type: 'tekst', heading: title || 'Nytt ledd', text: '', instr: '',
				alts: [], selAlt: null, enabled: true, optional: false, salmeNr: '', salmeTittel: ''
			});
			markDirty();
		});
	}

	function flyttSeksjon(si, retning) {
		const til = si + retning;
		if (til < 0 || til >= o.sections.length) return;
		flipOver('#editor .section');
		const [sec] = o.sections.splice(si, 1);
		o.sections.splice(til, 0, sec);
		markDirty();
	}

	function addSection() {
		prompt('Nytt hovedavsnitt', 'Navn på avsnittet', (title) => {
			o.sections.push({ title: title || 'Nytt avsnitt', items: [] });
			markDirty();
		});
	}

	function delSection(si) {
		confirmBox('Slett avsnitt', `Slette hele avsnittet «${o.sections[si].title}» med ${o.sections[si].items.length} ledd?`, () => {
			flipOver('#editor .section');
			o.sections.splice(si, 1);
			markDirty();
		});
	}

	function addAlt() {
		const items = o.sections.flatMap((s) => s.items);
		const item = items.at(-1);
		if (!item) return;
		item.alts = item.alts ?? [];
		item.alts.push({ label: `Alternativ ${String.fromCharCode(97 + item.alts.length)}`, text: '[Skriv tekst her]' });
		item.selAlt = item.alts.length - 1;
		markDirty();
	}

	function onSave() {
		saveCurrent();
	}

	function hentFraMal() {
		const tpl = app.templates.find((t) => t.id === o.templateId);
		if (!tpl) return;
		const missing = tpl.sections.map((s) => s.title).filter((t) => !o.sections.some((s) => s.title === t));
		if (!missing.length) {
			confirmBox('Hent del fra mal', 'Alle deler fra malen ligger allerede i gudstjenesten.', () => {});
			return;
		}
		chooseSectionsModal(missing, (valgte) => {
			if (!valgte.length) return;
			insertSectionsFromTemplate(o, valgte);
			markDirty();
		});
	}
</script>

<svelte:window
	onkeydown={(e) => {
		// ⌘S / Ctrl+S lagrer
		if ((e.metaKey || e.ctrlKey) && e.key === 's') {
			e.preventDefault();
			onSave();
		}
	}}
/>

<div id="editor" class:skjul-roller={!(app.current?.visRoles ?? true)} class:skjul-salmeinfo={!(app.current?.visSalmeinfo ?? true)} class:laast={app.current?.__låst === true}>	<header id="ed-head">
		<input id="ed-name" bind:value={o.name} oninput={markDirty} placeholder="Navn på gudstjenesten" spellcheck="false" />
	</header>
	<div id="ed-date-line">{nlDate(o.date)}{#if o.kirkeaar}&nbsp;– {o.kirkeaar.name}{/if}</div>

	{#each o.sections as sec, si (si)}
		<div class="section" id="sec-{si}" class:lenket-sec={!!sec.__lenket}>
			<div class="sec-head">
				{#if sec.__lenket}
				<span class="sec-lenket" title="Koblet til malen — innholdet fornyes ved åpning og kan ikke redigeres her">{@html mdi("link-variant", 11)} lenket</span>
			{/if}
			<span class="sec-title" contenteditable={sec.__lenket ? "false" : "plaintext-only"} spellcheck="false"
				readonly={!!sec.__lenket}
				onblur={(e) => { if (e.target.textContent !== sec.title) { sec.title = e.target.textContent; markDirty(); } }}
			>{sec.title}</span>
			{#if !sec.__lenket && harDelGrupper}
				<span class="sec-delgruppe sec-delgruppe-stat" title="Variasjon (enten/eller) — avsnittet tas bare med når denne gruppen er valgt ved oppretting">{@html mdi("source-branch", 12)} {sec.delGruppe ? sec.delGruppe[0].toUpperCase() + sec.delGruppe.slice(1) : 'Standard'}</span>
			{/if}
			{#if !sec.__lenket && (sec.alternativer?.length || sec.alternativ)}
				<span class="sec-delgruppe sec-delgruppe-stat" title="Alternativ (flervalg) — hele avsnittet tas bare med når dette alternativet er valgt ved oppretting">{@html mdi("shuffle-variant", 12)} {(sec.alternativer ?? (sec.alternativ ? [sec.alternativ] : [])).map((t) => t[0].toUpperCase() + t.slice(1)).join(', ')}</span>
			{/if}
				{#if !sec.__lenket}
				<button class="sec-flytt" title="Flytt avsnittet opp" onclick={() => flyttSeksjon(si, -1)} disabled={si === 0}>{@html mdi("arrow-up", 13)}</button>
				{#if erSkriftlesningKilde(o, sec.title) && sec.items.length >= 5}
					<button class="sec-velg-tekster" title="Velg hvilke tekster som skal være med" onclick={() => velgTeksterModal(sec)}>{@html mdi("format-list-bulleted", 14)} Velg tekster …</button>
				{/if}
				<button class="sec-flytt" title="Flytt avsnittet ned" onclick={() => flyttSeksjon(si, 1)} disabled={si === o.sections.length - 1}>{@html mdi("arrow-down", 13)}</button>
				<button onclick={() => addItem(si)}>+ ledd</button>
				<SlettKnap klasse="del-sec" title="Slett hele avsnittet" onclick={() => delSection(si)} />
				{/if}
			</div>
			<div class="sec-items">
				{#each sec.items as it, ii (it.id)}
					{#if !(app.kind === 'service' && erSkriftlesningKilde(o, sec.title) && it.enabled === false)}
					<!-- uvalgte skriftlesninger er skjult i gudstjenester — velges på nytt via «Velg tekster …» -->
					<div
						id={'ledd-' + it.id}
						role="presentation"
						class="dnd-wrap"
						class:drag-target={dragOver && dragOver.si === si && dragOver.ii === ii && dragOver.før}
						class:drag-target-etter={dragOver && dragOver.si === si && dragOver.ii === ii && !dragOver.før}
						draggable={draggable}
						onmousedown={(e) => {
							// kun dra fra leddhodet — ikke fra tittel/tekst/input/contenteditable
							draggable = !!e.target.closest('.item-head') && !e.target.closest('[contenteditable], input, textarea');
						}}
						ondragstart={(e) => onDragStart(e, si, ii)}
						ondragover={(e) => onDragOver(e, si, ii)}
						ondrop={(e) => onDrop(e, si, ii)}
						ondragend={onDragEnd}
					>
						<Item {it} {si} {ii} bokstav={erSkriftlesningKilde(o, sec.title) ? skriftBokstav(it, ii) : null} />
					</div>
					{/if}
				{/each}
			</div>
		</div>
	{/each}

	<div id="add-area">
		{#if app.kind === 'service'}
			<button onclick={hentFraMal}>Hent del fra mal</button>
		{/if}
	</div>
</div>
