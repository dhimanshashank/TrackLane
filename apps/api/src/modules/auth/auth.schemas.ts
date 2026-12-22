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

const passwordSchema = z.string().min(8).max(128);

// Email is the sign-in name, so changing it needs the current password. Name changes do not.
export const updateMeSchema = z
  .object({
    first_name: nameSchema.optional(),
    last_name: nameSchema.nullable().optional(),
    email: emailSchema.optional(),
    current_password: z.string().nonempty().max(128).optional(),
  })
  .refine(
    (body) =>
      body.first_name !== undefined || body.last_name !== undefined || body.email !== undefined,
    "Send at least one field to update",
  );

export const changePasswordSchema = z
  .object({
    current_password: z.string().nonempty().max(128),
    new_password: passwordSchema,
  })
  .refine((body) => body.new_password !== body.current_password, {
    message: "Choose a password you have not used here",
    path: ["new_password"],
  });

export type UpdateMeBody = z.infer<typeof updateMeSchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;
