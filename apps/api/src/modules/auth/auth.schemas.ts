import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const nameSchema = z.string().trim().min(1).max(100);

export const signupSchema = z.object({
  email: emailSchema,
  password: z.string().min(8).max(128),
  first_name: nameSchema,
  last_name: nameSchema.optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().nonempty().max(128),
  stay_signed_in: z.boolean().default(false),
});

export type SignupBody = z.infer<typeof signupSchema>;
export type LoginBody = z.infer<typeof loginSchema>;
