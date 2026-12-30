/** Vim-underdeler (26.12): sorteringen av leddets underdeler i BRUKERENS
 *  rekkefølge (logisk: innledning → hoveddel → avslutning → instruks),
 *  uavhengig av DOM-rekkefølgen. Ren modul — node-testbar.
 *  entries: [{ el, navn }] (navn = data-vim-del-verdien); ukjente navn droppes;
 *  lik rekkefølge innen samme navn (stabil). */
export const VIM_DEL_REKKE = ['innledning', 'hoveddel', 'avslutning', 'instruks'];

export function sorterVimDeler(entries) {
	return (entries ?? [])
		.map((x, i) => ({ el: x.el, r: VIM_DEL_REKKE.indexOf(x.navn), i }))
		.filter((x) => x.r >= 0)
		.sort((x, y) => x.r - y.r || x.i - y.i)
		.map((x) => x.el);
}
