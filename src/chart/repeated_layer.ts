import {Layer, LayoutNode} from 'topola/core';
import {TextBoxTheme} from 'topola/toolkit';
import {RepeatedBranch} from './repeated_branches';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HEIGHT = 14;
/** Distance between the middle of the [+] button and the sign. */
const OFFSET = 9;
/** Size of Topola's [+] button. */
const BUTTON_SIZE = 12;

/**
 * Signs next to the [+] of the branches that are drawn somewhere else (see
 * repeated_branches). A click calls `onClick`.
 */
export function repeatedBranchesLayer<T extends TextBoxTheme>(options: {
  getRepeated: () => readonly RepeatedBranch[];
  label: string;
  tooltip: string;
  onClick: (branch: RepeatedBranch) => void;
}): Layer<T> {
  const {label, tooltip} = options;
  return {
    id: 'repeated-branches',
    slot: 'front',
    getCss: (scope) =>
      [
        `${scope} .repeated-branch { cursor: pointer; }`,
        `${scope} .repeated-branch text { font-size: 9px; font-weight: 700; }`,
      ].join('\n'),
    render: ({group, layout, measurer, theme, animation}) => {
      const font = {
        fontFamily: theme.fontFamily,
        fontSize: 9,
        fontWeight: 700,
      };
      const width = Math.ceil(measurer.measureWidth(label, font)) + HEIGHT;
      const nodes = new Map<string, LayoutNode>(
        layout.nodes.map((node) => [node.id, node]),
      );
      const old = new Map<string, SVGGElement>();
      group
        .querySelectorAll<SVGGElement>('g.repeated-branch')
        .forEach((g) => old.set(g.getAttribute('data-key') || '', g));
      for (const branch of options.getRepeated()) {
        const node = nodes.get(branch.nodeId);
        if (!node) {
          continue;
        }
        const key = `${branch.nodeId}:${branch.slot}`;
        const anchor = node.expanderAnchors[branch.slot];
        const side = branch.slot === 'children' ? 1 : -1;
        const x = node.x + anchor.x + OFFSET;
        const y = node.y + anchor.y + (side * BUTTON_SIZE) / 2 - HEIGHT / 2;
        const transform = `translate(${x}, ${y})`;
        // Drawn again if it stays: its branch or its colours may be others.
        const existing = old.get(key);
        old.delete(key);
        const doc = group.ownerDocument;
        const g = existing ?? doc.createElementNS(SVG_NS, 'g');
        g.replaceChildren();
        g.setAttribute('class', 'repeated-branch');
        g.setAttribute('data-key', key);
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', tooltip);
        const title = doc.createElementNS(SVG_NS, 'title');
        title.textContent = tooltip;
        const rect = doc.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('width', String(width));
        rect.setAttribute('height', String(HEIGHT));
        rect.setAttribute('rx', String(HEIGHT / 2));
        rect.setAttribute('fill', theme.textColor);
        const text = doc.createElementNS(SVG_NS, 'text');
        text.setAttribute('x', String(width / 2));
        text.setAttribute('y', '10');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('fill', theme.boxFill);
        text.textContent = label;
        g.append(title, rect, text);
        g.onclick = (event) => {
          event.stopPropagation();
          options.onClick(branch);
        };
        if (existing) {
          animation.move(g, {transform});
        } else {
          g.setAttribute('transform', transform);
          group.appendChild(g);
          animation.appear(g);
        }
      }
      old.forEach((g) => animation.disappear(g));
    },
  };
}
