export interface LoginFormValues { email: string; password: string }
export interface SignupFormValues extends LoginFormValues { firstName: string; lastName?: string }
export interface ChangePasswordFormValues { currentPassword: string; newPassword: string }
