import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { protectedProcedure } from "#src/procedures.ts";

const todoId = z.object({ id: z.int().positive() });

const translateMissingTodo = (error: Error): never => {
  if (error instanceof Error && "code" in error && error.code === "P2025") {
    throw new ORPCError("NOT_FOUND", { message: "Todo not found" });
  }

  throw error;
};

export const todosRouter = {
  create: protectedProcedure
    .input(z.object({ title: z.string().trim().min(1).max(200) }))
    .handler(
      async ({ context, input }) =>
        await context.db.todo.create({
          data: { ...input, userId: context.session.user.id },
        })
    ),

  delete: protectedProcedure
    .input(todoId)
    .handler(
      async ({ context, input }) =>
        await context.db.todo
          .delete({ where: { id: input.id, userId: context.session.user.id } })
          .catch(translateMissingTodo)
    ),

  list: protectedProcedure.handler(
    async ({ context }) =>
      await context.db.todo.findMany({
        orderBy: { id: "asc" },
        where: { userId: context.session.user.id },
      })
  ),

  update: protectedProcedure
    .input(todoId.extend({ completed: z.boolean() }))
    .handler(
      async ({ context, input: { id, ...data } }) =>
        await context.db.todo
          .update({ data, where: { id, userId: context.session.user.id } })
          .catch(translateMissingTodo)
    ),
};
