import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey<DecorationSet>('ink');
const LIFETIME_MS = 650;
/** Only typed characters get ink; pastes and big edits appear instantly. */
const MAX_TYPED = 3;

/**
 * "Live ink": every freshly typed character is wrapped for a moment in an
 * `.ink` span whose CSS animation fades it in like ink soaking into paper.
 * Skipped during IME composition (mobile keyboards) so it never fights the OS.
 */
export const Ink = Extension.create({
  name: 'ink',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            let next = set.map(tr.mapping, tr.doc);
            const meta = tr.getMeta(key) as { expire: number } | undefined;
            if (meta) next = next.remove(next.find(undefined, undefined, (spec: { t?: number }) => (spec.t ?? 0) <= meta.expire));
            if (!tr.docChanged || tr.getMeta('composition') !== undefined || tr.getMeta('paste') || tr.getMeta('uiEvent')) return next;
            const added: Decoration[] = [];
            const now = Date.now();
            tr.steps.forEach((step, i) => {
              step.getMap().forEach((_a, _b, from, to) => {
                if (to <= from || to - from > MAX_TYPED) return;
                const rest = tr.mapping.slice(i + 1);
                const f = rest.map(from, 1);
                const t = rest.map(to, -1);
                if (t > f) added.push(Decoration.inline(f, t, { class: 'ink' }, { t: now }));
              });
            });
            return added.length ? next.add(tr.doc, added) : next;
          },
        },
        props: {
          decorations: (state) => key.getState(state),
        },
        view(view) {
          const id = window.setInterval(() => {
            const set = key.getState(view.state);
            if (!set || set === DecorationSet.empty || view.composing) return;
            const expire = Date.now() - LIFETIME_MS;
            if (set.find(undefined, undefined, (spec: { t?: number }) => (spec.t ?? 0) <= expire).length) {
              view.dispatch(view.state.tr.setMeta(key, { expire }).setMeta('addToHistory', false));
            }
          }, 250);
          return { destroy: () => window.clearInterval(id) };
        },
      }),
    ];
  },
});
