const LINES_PER_BOX=4,LAYER_COUNT=6;

function sortJsonValue(value         )          {
  if (Array.isArray(value)) return value.map(sortJsonValue)
  if (value !== null && typeof value === 'object') {
    const record = value
    const sorted                          = {}
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortJsonValue(record[key])
    }
    return sorted
  }
  return value
}

/** Canonical string form of a call's arguments: deep key-sort, then stringify. */
function canonicalize(argumentsValue         )         {
  return JSON.stringify(sortJsonValue(argumentsValue))
}
// Helpers for building and checking RPG Maker MV event command lists.

export function cmd(code        , indent        , ...parameters           )      {
  return { code, indent, parameters };
}

/**
 * The blank row the MV editor writes at the end of every block branch body: `{code:0}` at the body's indent (an
 * empty branch is that row alone). The engine skips it. Shared by the dialogue compiler and the event templates.
 */
export function branchEnd(bodyIndent        )      {
  return cmd(0, bodyIndent);
}

/** Returns the list with a trailing `{code:0}` terminator, adding one only if missing. */
export function terminated(list       )        {
  if (list.length > 0 && list[list.length - 1].code === 0) return list;
  return [...list, cmd(0, 0)];
}

// opener code -> block description
const BLOCKS                        = {
  102: { name: "Show Choices", closer: 404, closerName: "End Choices", siblings: [402, 403] },
  111: { name: "Conditional Branch", closer: 412, closerName: "Branch End", siblings: [411] },
  112: { name: "Loop", closer: 413, closerName: "Repeat Above", siblings: [] },
  301: { name: "Battle Processing", closer: 604, closerName: "End of Battle", siblings: [601, 602, 603] },
};

const CLOSER_OF = new Map                (); // closer/sibling code -> opener code
for (const [opener, b] of Object.entries(BLOCKS)) {
  CLOSER_OF.set(b.closer, Number(opener));
  for (const s of b.siblings) CLOSER_OF.set(s, Number(opener));
}

/**
 * True when the Battle Processing (301) at `index` has branches: the editor writes 601/602/603 (and the closer 604)
 * only when "Can Escape" or "Continue when Loss" is on, so a 301 whose next command is not a branch at the same
 * indent is a single command with no block.
 */
export function battleHasBranches(list                , index        )          {
  const next = list[index + 1];
  return list[index]?.code === 301 && next !== undefined && next.indent === list[index].indent && (next.code === 601 || next.code === 602 || next.code === 603);
}

/** Human-readable problems with a command list; `[]` when it is valid. */
export function validateCommandList(list       )           {
  const problems           = [];
  const unclosed = (o      ) => {
    const b = BLOCKS[o.code];
    problems.push(`index ${o.index} (code ${o.code}): ${b.name} has no matching ${b.closerName} (${b.closer})`);
  };

  if (list.length === 0) {
    problems.push("index 0: list is empty and has no terminator (code 0)");
    return problems;
  }
  const last = list.length - 1;
  if (list[last].code !== 0) {
    problems.push(`index ${last} (code ${list[last].code}): list does not end with a terminator (code 0)`);
  }

  const stack         = [];
  list.forEach((c, i) => {
    if (i > 0 && c.indent > list[i - 1].indent + 1) {
      problems.push(`index ${i} (code ${c.code}): indent jumps from ${list[i - 1].indent} to ${c.indent}`);
    }
    if (BLOCKS[c.code]) {
      if (c.code === 301 && !battleHasBranches(list, i)) return; // branchless battle: a single command
      stack.push({ code: c.code, indent: c.indent, index: i });
      return;
    }
    const opener = CLOSER_OF.get(c.code);
    if (opener === undefined) return;
    // Anything still open deeper than this command was never closed.
    while (stack.length > 0 && stack[stack.length - 1].indent > c.indent) unclosed(stack.pop() );
    const top = stack[stack.length - 1];
    if (!top || top.indent !== c.indent || top.code !== opener) {
      problems.push(`index ${i} (code ${c.code}): no matching ${BLOCKS[opener].name} (${opener}) open at indent ${c.indent}`);
    } else if (c.code === BLOCKS[opener].closer) {
      stack.pop();
    }
  });
  while (stack.length > 0) unclosed(stack.pop() );

  return problems.sort((a, b) => Number(a.match(/index (\d+)/) [1]) - Number(b.match(/index (\d+)/) [1]));
}

export const DEFAULT_EVENT_PAGE = {
  conditions: {
    actorId: 1,
    actorValid: false,
    itemId: 1,
    itemValid: false,
    selfSwitchCh: "A",
    selfSwitchValid: false,
    switch1Id: 1,
    switch1Valid: false,
    switch2Id: 1,
    switch2Valid: false,
    variableId: 1,
    variableValid: false,
    variableValue: 0,
  },
  directionFix: false,
  image: {
    tileId: 0,
    characterName: "",
    direction: 2,
    pattern: 1,
    characterIndex: 0,
  },
  list: [{ code: 0, indent: 0, parameters: [] }],
  moveFrequency: 3,
  moveRoute: {
    list: [{ code: 0, parameters: [] }],
    repeat: true,
    skippable: false,
    wait: false,
  },
  moveSpeed: 3,
  moveType: 0,
  priorityType: 1,
  stepAnime: false,
  through: false,
  trigger: 0,
  walkAnime: true,
};
export function messageCommands(
  lines          ,
  face        ,
  faceIndex        ,
  background        ,
  position        ,
  indent        ,
)        {
  const out        = [];
  for (let i = 0; i < lines.length; i += LINES_PER_BOX) {
    out.push(cmd(101, indent, face, faceIndex, background, position));
    for (const line of lines.slice(i, i + LINES_PER_BOX)) out.push(cmd(401, indent, line));
  }
  return out;
}


/** JSON with object keys sorted, so key order never makes two equal events look different. */
function stable(value         )         {
  return JSON.stringify(value, (_key, v         ) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v                           ).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v
  );
}

function byId(events                                   )                         {
  const result = new Map                   ();
  for (const e of events ?? []) if (e) result.set(e.id, e);
  return result;
}

function withoutPosition(e           )         {
  const { x: _x, y: _y, ...rest } = e;
  return stable(rest);
}

export function diffMaps(before             , after             )          {
  const sizeChanged = before.width !== after.width || before.height !== after.height;
  const w = Math.min(before.width, after.width);
  const h = Math.min(before.height, after.height);
  const changedCells          = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < LAYER_COUNT; z++) {
        if (before.data[(z * before.height + y) * before.width + x] !== after.data[(z * after.height + y) * after.width + x]) {
          changedCells.push({ x, y });
          break;
        }
      }
    }
  }

  const oldEvents = byId(before.events);
  const newEvents = byId(after.events);
  const events                    = { added: [], removed: [], moved: [], edited: [] };
  for (const [id, e] of newEvents) {
    const old = oldEvents.get(id);
    if (!old) {
      events.added.push(id);
      continue;
    }
    if (old.x !== e.x || old.y !== e.y) events.moved.push(id);
    if (withoutPosition(old) !== withoutPosition(e)) events.edited.push(id);
  }
  for (const id of oldEvents.keys()) if (!newEvents.has(id)) events.removed.push(id);
  for (const list of Object.values(events)) list.sort((a, b) => a - b);

  return { sizeChanged, changedCells, events };
}

export {canonicalize};
