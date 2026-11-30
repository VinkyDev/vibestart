import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { todos } from "@my-app/db/schema/todos";
import { eq } from "drizzle-orm";

import type { Services } from "#src/services.ts";

const json = <T extends z.ZodType>(schema: T) => ({
  "application/json": { schema },
});

const todo = z
  .object({
    completed: z.boolean(),
    createdAt: z.iso.datetime(),
    id: z.int(),
    title: z.string(),
  })
  .openapi("Todo");

const params = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .openapi({ param: { in: "path", name: "id" } }),
});

const invalid = { description: "The request does not match its schema" };

const notFound = {
  content: json(z.object({ message: z.string() })),
  description: "No todo has this id",
};

const listTodos = createRoute({
  method: "get",
  path: "/",
  responses: {
    200: {
      content: json(z.array(todo)),
      description: "Every todo, oldest first",
    },
  },
});

const createTodo = createRoute({
  method: "post",
  path: "/",
  request: {
    body: {
      content: json(z.object({ title: z.string().trim().min(1).max(200) })),
      required: true,
    },
  },
  responses: {
    201: { content: json(todo), description: "The created todo" },
    400: invalid,
  },
});

const updateTodo = createRoute({
  method: "patch",
  path: "/{id}",
  request: {
    body: {
      content: json(z.object({ completed: z.boolean() })),
      required: true,
    },
    params,
  },
  responses: {
    200: { content: json(todo), description: "The updated todo" },
    400: invalid,
    404: notFound,
  },
});

const deleteTodo = createRoute({
  method: "delete",
  path: "/{id}",
  request: { params },
  responses: {
    200: { content: json(todo), description: "The deleted todo" },
    404: notFound,
  },
});

const todoNotFound = { message: "Todo not found" };

export const todoRoutes = ({ db }: Services) => {
  const findTodo = (id: number) => db.query.todos.findFirst({ where: { id } });

  return new OpenAPIHono()
    .openapi(listTodos, async (c) =>
      c.json(await db.query.todos.findMany({ orderBy: { id: "asc" } }), 200)
    )
    .openapi(createTodo, async (c) => {
      const [created] = await db
        .insert(todos)
        .values(c.req.valid("json"))
        .$returningId();

      const row =
        created === undefined ? undefined : await findTodo(created.id);

      if (row === undefined) {
        throw new Error("The insert returned no row");
      }

      return c.json(row, 201);
    })
    .openapi(updateTodo, async (c) => {
      const { id } = c.req.valid("param");

      const [result] = await db
        .update(todos)
        .set(c.req.valid("json"))
        .where(eq(todos.id, id));

      if (result.affectedRows === 0) {
        return c.json(todoNotFound, 404);
      }

      const row = await findTodo(id);

      return row === undefined ? c.json(todoNotFound, 404) : c.json(row, 200);
    })
    .openapi(deleteTodo, async (c) => {
      const { id } = c.req.valid("param");
      const row = await findTodo(id);

      if (row === undefined) {
        return c.json(todoNotFound, 404);
      }

      const [result] = await db.delete(todos).where(eq(todos.id, id));

      return result.affectedRows === 0 ? c.json(todoNotFound, 404) : c.json(row, 200);
    });
};
