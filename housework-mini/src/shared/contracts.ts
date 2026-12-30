// Types shared by the Worker API and the web app. Only public fields live here.
export type Role = 'USER' | 'ADMIN';

export interface PublicUser {
  id: number;
  username: string;
  role: Role;
}

export type FieldErrors = Partial<Record<'username' | 'password' | 'confirm', string>>;

export interface ApiError {
  msg?: string;
  errors?: FieldErrors;
}

export interface RegisterBody {
  username: string;
  password: string;
  confirm: string;
}

export interface LoginBody {
  username: string;
  password: string;
}
