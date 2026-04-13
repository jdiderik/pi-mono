import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ExtensionContext } from "../src/core/extensions/types.js";
import { createEditToolDefinition } from "../src/core/tools/edit.js";

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "pi-edit-extra-props-"));
	tempDirs.push(dir);
	return dir;
}

afterEach(async () => {
	await Promise.all(tempDirs.splice(0, tempDirs.length).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("edit tool prepareArguments — extra properties shim", () => {
	it("strips `path` from each edit element when top-level path is also present", () => {
		const definition = createEditToolDefinition(process.cwd());
		const prepared = definition.prepareArguments!({
			path: "file.txt",
			edits: [
				{ oldText: "a", newText: "b", path: "file.txt" },
				{ oldText: "c", newText: "d", path: "file.txt" },
			],
		});
		expect(prepared).toEqual({
			path: "file.txt",
			edits: [
				{ oldText: "a", newText: "b" },
				{ oldText: "c", newText: "d" },
			],
		});
	});

	it("lifts the first inner `path` to top level when top-level path is missing", () => {
		const definition = createEditToolDefinition(process.cwd());
		const prepared = definition.prepareArguments!({
			edits: [
				{ oldText: "a", newText: "b", path: "file.txt" },
				{ oldText: "c", newText: "d", path: "ignored.txt" },
			],
		});
		expect(prepared).toEqual({
			path: "file.txt",
			edits: [
				{ oldText: "a", newText: "b" },
				{ oldText: "c", newText: "d" },
			],
		});
	});

	it("strips arbitrary extra properties from each edit element", () => {
		const definition = createEditToolDefinition(process.cwd());
		const prepared = definition.prepareArguments!({
			path: "file.txt",
			edits: [{ oldText: "a", newText: "b", explanation: "swap a→b", index: 0 }],
		});
		expect(prepared).toEqual({
			path: "file.txt",
			edits: [{ oldText: "a", newText: "b" }],
		});
	});

	it("passes through valid input unchanged (reference equality)", () => {
		const definition = createEditToolDefinition(process.cwd());
		const input = {
			path: "file.txt",
			edits: [{ oldText: "a", newText: "b" }],
		};
		const prepared = definition.prepareArguments!(input);
		expect(prepared).toBe(input);
	});

	it("composes with the legacy oldText/newText top-level shim", () => {
		const definition = createEditToolDefinition(process.cwd());
		const prepared = definition.prepareArguments!({
			path: "file.txt",
			oldText: "a",
			newText: "b",
			edits: [{ oldText: "c", newText: "d", path: "file.txt" }],
		});
		expect(prepared).toEqual({
			path: "file.txt",
			edits: [
				{ oldText: "c", newText: "d" },
				{ oldText: "a", newText: "b" },
			],
		});
	});

	it("prepared args with stripped element-path execute correctly", async () => {
		const dir = await createTempDir();
		const filePath = join(dir, "extras.txt");
		await writeFile(filePath, "before\n", "utf8");

		const definition = createEditToolDefinition(dir);
		const prepared = definition.prepareArguments!({
			path: "extras.txt",
			edits: [{ oldText: "before", newText: "after", path: "extras.txt" }],
		});

		const result = await definition.execute("tool-1", prepared, undefined, undefined, {} as ExtensionContext);
		expect(result.content).toEqual([{ type: "text", text: "Successfully replaced 1 block(s) in extras.txt." }]);
		expect(await readFile(filePath, "utf8")).toBe("after\n");
	});
});
