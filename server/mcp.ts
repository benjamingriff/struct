import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { chunk, localDate, plan } from '../src/domain/planner.ts';
import { locked } from '../src/domain/schedule.ts';
import type { plannerService } from './service.ts';

// Use the same fields for full and partial writes. The service validates the complete schedule.
const day = z.strictObject(plan.shape);
const patch = day
  .partial({ wake: true, bed: true, blocks: true })
  .refine(({ wake, bed, blocks }) => wake !== undefined || bed !== undefined || blocks !== undefined, 'Supply wake, bed or blocks.');
// Neither timing nor unlocked is editable here.
const { id, title, icon, start, end, done } = plan.shape.blocks.element.shape;
const edits = z.strictObject({
  date: day.shape.date,
  revision: day.shape.revision,
  edits: z
    .array(
      z
        .strictObject({ title, icon, start, end, done })
        .partial()
        .extend({ id })
        .refine((edit) => Object.keys(edit).length > 1, 'Supply title, icon, start, end or done.'),
    )
    .min(1)
    .refine((list) => new Set(list.map((edit) => edit.id)).size === list.length, 'Edit each block ID once.'),
});
const readOnly = { readOnlyHint: true };
const noArgs = z.strictObject({});

function error(text: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text }] };
}

class UnknownBlocks extends Error {}

// The SDK sends thrown messages to clients. Keep database errors private.
async function result(run: () => Promise<Record<string, unknown> | null>): Promise<CallToolResult> {
  try {
    const value = await run();
    if (!value) return error('revision_conflict: Call get_day and reconcile the latest edits before saving again.');
    return { structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] };
  } catch (cause) {
    if (cause instanceof z.ZodError) {
      return error(
        'Invalid schedule. Use whole minutes, 0 <= wake < bed <= 1440. Give blocks unique IDs and positive lengths within wake and bed, with no overlaps. Keep fixed starts and locked clear intervals. Clear time cannot be completed.',
      );
    }
    if (cause instanceof UnknownBlocks) return error(`unknown_block: ${cause.message} Nothing was saved. Use IDs from get_day.`);
    return error('Planner unavailable. Check the saved state before retrying.');
  }
}

/** One stateless request per authenticated planner. No user or session state survives between calls. */
export async function plannerMcp(request: Request, planner: ReturnType<typeof plannerService>) {
  const server = new McpServer(
    { name: 'struct', version: '1.0.0' },
    {
      instructions:
        'Use the person’s local YYYY-MM-DD date and whole minutes from local midnight. Read get_day before writing. Prefer edit_blocks for changes to existing blocks. Preserve IDs, done flags, timing and unlocked. Fixed starts and locked clear intervals stay put. Only unlock on request, using timing flexible for fixed tasks or timing clear with unlocked true for clear time.',
    },
  );

  // Keep locks on retained IDs when older agents omit timing. Full replacements can still remove blocks.
  async function write(input: z.infer<typeof patch>) {
    const current = await planner.day(input.date);
    if (current.revision !== input.revision) return null;
    const previous = new Map(current.blocks.map((b) => [b.id, b]));
    const blocks =
      input.blocks?.map((b) => {
        const old = previous.get(b.id);
        if (!old) return b;
        if (old.unlocked && (b.timing === undefined || b.timing === 'clear')) {
          return { ...b, timing: 'clear' as const, unlocked: true as const };
        }
        if (!locked(old) || b.timing === 'flexible' || (old.timing === 'clear' && b.unlocked)) return b;
        if (old.start !== b.start || (old.timing === 'clear' && old.end !== b.end)) {
          throw new z.ZodError([{ code: 'custom', path: ['blocks'], message: 'Protected time changed' }]);
        }
        return { ...b, timing: b.timing ?? old.timing };
      }) ?? current.blocks;
    return planner.saveDay({ ...current, ...input, blocks });
  }

  // Merge edits into the day at the caller's revision, then save through the same lock, schedule and revision checks.
  async function edit(input: z.infer<typeof edits>) {
    const current = await planner.day(input.date);
    if (current.revision !== input.revision) return null;
    const changes = new Map(input.edits.map((change) => [change.id, change]));
    const blocks = current.blocks.map((b) => ({ ...b, ...changes.get(b.id) }));
    for (const b of blocks) changes.delete(b.id);
    if (changes.size) throw new UnknownBlocks(`No block on ${input.date} has ID ${JSON.stringify([...changes.keys()])}.`);
    return write({ date: input.date, revision: input.revision, blocks });
  }

  server.registerTool(
    'get_day',
    {
      description: 'Read one local day and its revision. Unsaved days start at revision 0 with the current preferences.',
      inputSchema: z.strictObject({ date: localDate }),
      annotations: readOnly,
    },
    ({ date }) => result(() => planner.day(date)),
  );

  server.registerTool(
    'edit_blocks',
    {
      description:
        'Preferred way to change existing blocks. Send the revision from get_day and each changed block once, by ID, with only its new title, icon, start, end or done. All edits save together or not at all, so include any neighbour that has to move. Omitted fields, locks and other blocks stay unchanged. Cannot add, remove or unlock blocks.',
      inputSchema: edits,
    },
    (input) => result(() => edit(input)),
  );

  server.registerTool(
    'set_day',
    {
      description:
        'Atomically replace a whole local day using the revision from get_day. Include every block with an explicit done flag. Prefer edit_blocks to change existing blocks.',
      inputSchema: day,
    },
    (input) => result(() => write(input)),
  );

  server.registerTool(
    'update_day',
    {
      description:
        'Change wake, bed or blocks at the revision from get_day. Omitted fields stay unchanged. Supplying blocks replaces the entire list, so prefer edit_blocks to change existing blocks.',
      inputSchema: patch,
    },
    (input) => result(() => write(input)),
  );

  server.registerTool(
    'list_chunks',
    {
      description: 'List reusable block templates. Give each scheduled copy its own block ID.',
      inputSchema: noArgs,
      annotations: readOnly,
    },
    () => result(async () => ({ chunks: await planner.chunks() })),
  );

  server.registerTool(
    'create_chunk',
    {
      description: 'Create a reusable template with a duration in minutes. Returns a new ID without scheduling a block.',
      inputSchema: chunk.omit({ id: true }),
      annotations: { destructiveHint: false },
    },
    (input) => result(() => planner.saveChunk({ ...input, id: randomUUID() })),
  );

  server.registerTool(
    'get_preferences',
    {
      description: 'Read default wake and bed times in minutes from local midnight.',
      inputSchema: noArgs,
      annotations: readOnly,
    },
    () => result(planner.preferences),
  );

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
