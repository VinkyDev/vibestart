import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { publicProcedure } from "#src/procedures.ts";

const todoId = z.object({ id: z.int().positive() });

const translateMissingTodo = (error: Error): never => {
  if (error instanceof Error && "code" in error && error.code === "P2025") {
    throw new ORPCError("NOT_FOUND", { message: "Todo not found" });
  }

  throw error;
};

export const todosRouter = {
  create: publicProcedure
    .input(z.object({ title: z.string().trim().min(1).max(200) }))
    .handler(
      async ({ context, input }) => await context.db.todo.create({ data: input })
    ),

  delete: publicProcedure.input(todoId).handler(
    async ({ context, input }) =>
      await context.db.todo.delete({ where: input }).catch(translateMissingTodo)
  ),

  list: publicProcedure.handler(
    async ({ context }) =>
      await context.db.todo.findMany({ orderBy: { id: "asc" } })
  ),

  update: publicProcedure
    .input(todoId.extend({ completed: z.boolean() }))
    .handler(
      async ({ context, input: { id, ...data } }) =>
        await context.db.todo.update({ data, where: { id } }).catch(translateMissingTodo)
    ),
};
