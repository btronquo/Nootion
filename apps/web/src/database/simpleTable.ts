import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import {
  applyView,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type DatabaseViewInfo,
  type FormulaResult,
  type RollupValue,
} from "@nootion/shared";
import { formatCalc, formatDateString, formatNumber, formatValue, numberFormatOf } from "./format";

/**
 * "Turn into simple table", from the menu of a database block: its rows become the lines of an ordinary table of the
 * page, with the text each cell shows. The database then goes to the trash, where it can be restored, unless the
 * block is a linked view (the database lives elsewhere) or the database isn't this page's own.
 */

/** A cell as the text it shows in the table, the way it reads (formatted numbers and dates, names of options…). */
export function plainCell(prop: DatabaseProperty, value: CellValue, data: DatabaseData): string {
  if (value === null || value === undefined) return "";
  switch (prop.type) {
    case "relation":
      return (value as string[])
        .map((id) => data.related[id]?.title ?? "")
        .filter(Boolean)
        .join(", ");
    case "rollup": {
      const r = value as RollupValue;
      const target = data.rollupTargets[prop.id];
      if (r.kind !== "list") return formatCalc(r, target);
      return target
        ? r.values
            .map((v) => plainCell(target, v, data))
            .filter(Boolean)
            .join(", ")
        : "";
    }
    case "formula": {
      const f = value as FormulaResult;
      switch (f.kind) {
        case "number":
          return formatNumber(f.value, numberFormatOf(prop));
        case "boolean":
          return f.value ? "✓" : "";
        case "date":
          return formatDateString(f.value);
        case "list":
          return f.value.join(", ");
        case "text":
          return f.value;
        default:
          return "";
      }
    }
    case "button":
      return "";
    default:
      return formatValue(prop, value, data.people);
  }
}

/** The columns shown by the view, title first, in its order (hidden ones and buttons left out). */
export function tableColumns(data: DatabaseData, view: DatabaseViewInfo | undefined): DatabaseProperty[] {
  const order = new Map((view?.config.columns ?? []).map((c, i) => [c.propertyId, { i, hidden: !!c.hidden }]));
  return [...data.properties]
    .filter((p) => p.type !== "button" && (p.type === "title" || !order.get(p.id)?.hidden))
    .sort((a, b) => Number(b.type === "title") - Number(a.type === "title") || (order.get(a.id)?.i ?? 1e9) - (order.get(b.id)?.i ?? 1e9));
}

/**
 * The text of the table: a line of column names, then a line per row. Every row is kept (the view's filters don't
 * apply: the rows it hides would be lost from sight), in the view's sort order.
 */
export function tableCells(data: DatabaseData, view: DatabaseViewInfo | undefined): string[][] {
  const columns = tableColumns(data, view);
  const rows: DatabaseRow[] = view?.config.sorts?.length ? applyView({ ...data }, { sorts: view.config.sorts }) : data.rows;
  return [
    columns.map((p) => p.name),
    ...rows.map((row) => columns.map((p) => (p.type === "title" ? row.title : plainCell(p, row.values[p.id] ?? null, data)))),
  ];
}

/** A cell's paragraph: its lines separated by line breaks. */
function paragraph(text: string): JSONContent {
  const content: JSONContent[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (i > 0) content.push({ type: "hardBreak" });
    if (line) content.push({ type: "text", text: line });
  });
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
}

/** The table of the editor holding these lines, the first one as its header. */
export function simpleTableJson(cells: string[][]): JSONContent {
  return {
    type: "table",
    content: cells.map((line, i) => ({
      type: "tableRow",
      content: line.map((text) => ({ type: i === 0 ? "tableHeader" : "tableCell", content: [paragraph(text)] })),
    })),
  };
}

/** The database block still showing this database, the nearest to where it was (the page may have changed meanwhile). */
export function findDatabaseBlock(doc: Node, block: { node: Node; pos: number }): number | null {
  if (doc.nodeAt(block.pos) === block.node) return block.pos;
  const { pageId, linked, linkId } = block.node.attrs;
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (node.type.name === "databaseBlock" && node.attrs.pageId === pageId && !!node.attrs.linked === !!linked && node.attrs.linkId === linkId) {
      if (found === null || Math.abs(pos - block.pos) < Math.abs(found - block.pos)) found = pos;
    }
    return !node.isAtom;
  });
  return found;
}
