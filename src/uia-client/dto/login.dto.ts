import { UiaApiEnvelope } from './uia-envelope';

/** Body for `POST /AppLogin`. `loggedInUser` is sent empty, matching the confirmed working request. */
export interface LoginRequestBody {
  loggedInUser: Record<string, never>;
  user: {
    username: string;
    password: string;
  };
}

export interface LoginReturnObject {
  role: string;
  permissions: string[];
  parentInsuranceCompany: number;
  name: string;
  location: string;
  userId: number;
  passwordChangeFlag: boolean;
  username: string;
  token: string;
}

export type LoginResponse = UiaApiEnvelope<LoginReturnObject>;

/** The subset of the login response needed to authenticate subsequent requests. */
export interface LoggedInUser {
  userId: number;
  token: string;
}
