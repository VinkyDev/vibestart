import type { Database } from "@my-app/db";
import { todos } from "@my-app/db/schema/todos";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "#src/procedures.ts";

const todoId = z.object({ id: z.int().positive() });

const findOrNotFound = async (db: Database, id: number, userId: string) => {
  const row = await db.query.todos.findFirst({ where: { id, userId } });

  if (row === undefined) {
    throw new ORPCError("NOT_FOUND", { message: "Todo not found" });
  }

  return row;
};

export const todosRouter = {
  create: protectedProcedure
    .input(z.object({ title: z.string().trim().min(1).max(200) }))
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;

      const [created] = await context.db
        .insert(todos)
        .values({ ...input, userId })
        .$returningId();

      if (created === undefined) {
        throw new Error("The insert returned no id");
      }

      return await findOrNotFound(context.db, created.id, userId);
    }),

  delete: protectedProcedure.input(todoId).handler(async ({ context, input: { id } }) => {
      const userId = context.session.user.id;

    const todo = await findOrNotFound(context.db, id, userId);

    const [result] = await context.db.delete(todos).where(and(eq(todos.id, id), eq(todos.userId, userId)));

    if (result.affectedRows === 0) {
      throw new ORPCError("NOT_FOUND", { message: "Todo not found" });
    }

    return todo;
  }),

  list: protectedProcedure.handler(({ context }) =>
    context.db.query.todos.findMany({
      orderBy: { id: "asc" },
      where: { userId: context.session.user.id },
    })
  ),

  update: protectedProcedure
    .input(todoId.extend({ completed: z.boolean() }))
    .handler(async ({ context, input: { id, ...values } }) => {
      const userId = context.session.user.id;

      const [result] = await context.db.update(todos).set(values).where(and(eq(todos.id, id), eq(todos.userId, userId)));

      if (result.affectedRows === 0) {
        throw new ORPCError("NOT_FOUND", { message: "Todo not found" });
      }

      return await findOrNotFound(context.db, id, userId);
    }),
};
