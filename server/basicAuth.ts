import type { Request, Response, NextFunction, RequestHandler } from "express";
import { storage } from "./storage";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    claims: {
      sub: string;
      email: string;
      first_name: string;
      last_name: string;
    };
  };
  isAuthenticated?: () => boolean;
}

// Basic authentication middleware
export const basicAuthMiddleware: RequestHandler = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const auth = req.headers.authorization;

  if (!auth || !auth.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Traffid Projects"');
    return res.status(401).json({ message: 'Authentication required' });
  }

  const credentials = Buffer.from(auth.slice(6), 'base64').toString('ascii');
  const [username, password] = credentials.split(':');

  const validUsername = process.env.BASIC_AUTH_USERNAME || 'admin';
  const validPassword = process.env.BASIC_AUTH_PASSWORD || 'admin123';

  if (username !== validUsername || password !== validPassword) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Traffid Projects"');
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  try {
    // Ensure user exists in database
    const userData = {
      id: 'basic-auth-user',
      email: `${username}@traffid.local`,
      firstName: 'Admin',
      lastName: 'User'
    };

    await storage.upsertUser(userData);

    // Set user object to match the expected interface from the original system
    req.user = {
      id: 'basic-auth-user',
      email: `${username}@traffid.local`,
      firstName: 'Admin',
      lastName: 'User',
      claims: {
        sub: 'basic-auth-user',
        email: `${username}@traffid.local`,
        first_name: 'Admin',
        last_name: 'User'
      }
    };

    req.isAuthenticated = () => true;

    next();
  } catch (error) {
    console.error('Error creating user in database:', error);
    res.status(500).json({ message: 'Authentication error' });
  }
};

// Export as isAuthenticated for compatibility with existing routes
export const isAuthenticated = basicAuthMiddleware;

// Simple user setup function (no complex session management needed)
export function setupBasicAuth() {
  console.log('Basic authentication initialized');
  console.log(`Username: ${process.env.BASIC_AUTH_USERNAME || 'admin'}`);
  console.log('Password: [hidden for security]');
}
