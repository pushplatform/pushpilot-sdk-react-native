/**
 * PushPlatform Core API Tests
 * Tests initialization, login, logout, permissions, lifecycle
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { NativeModules } from 'react-native';
import { PushPlatform } from '../PushPlatform';
import type { PushPlatformConfig } from '../types';

// Mock NativeModules
const mockNativeModule = NativeModules.PushPlatformBridge;

describe('PushPlatform Core API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset singleton state
    (PushPlatform as any).initialized = false;
    (PushPlatform as any)._instance = null;
  });

  describe('Initialization', () => {
    test('should initialize with valid configuration', async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);

      const config: PushPlatformConfig = {
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
        debugMode: true,
      };

      await PushPlatform.initialize(config);

      expect(mockNativeModule.initialize).toHaveBeenCalledWith({
        applicationId: config.applicationId,
        url: config.url,
        environment: 'development',
        debugMode: true,
      });
      expect(mockNativeModule.initialize).toHaveBeenCalledTimes(1);
    });

    test('passes foregroundBannerFallback only from the options object', async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);
      await PushPlatform.initialize('11111111-1111-1111-1111-111111111111');
      expect(mockNativeModule.initialize).toHaveBeenCalledWith({
        applicationId: '11111111-1111-1111-1111-111111111111',
        debugMode: false,
      });
      (PushPlatform as any).initialized = false;
      await PushPlatform.initialize({
        applicationId: '11111111-1111-1111-1111-111111111111',
        foregroundBannerFallback: 10,
      });
      expect(mockNativeModule.initialize).toHaveBeenLastCalledWith({
        applicationId: '11111111-1111-1111-1111-111111111111',
        debugMode: false,
        foregroundBannerFallback: 10,
      });
    });

    test('accepts an application id string', async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);
      await PushPlatform.initialize('11111111-1111-1111-1111-111111111111');
      expect(mockNativeModule.initialize).toHaveBeenCalledWith({
        applicationId: '11111111-1111-1111-1111-111111111111',
        debugMode: false,
      });
    });

    test('should reject initialization with missing applicationId', async () => {
      const config = {
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      } as PushPlatformConfig;

      await expect(PushPlatform.initialize(config)).rejects.toThrow(
        'applicationId is required'
      );

      expect(mockNativeModule.initialize).not.toHaveBeenCalled();
    });

    test('should reject initialization with invalid url', async () => {
      const config: PushPlatformConfig = {
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'not-a-url',
        environment: 'development',
      };

      await expect(PushPlatform.initialize(config)).rejects.toThrow(
        'must be a valid URL'
      );

      expect(mockNativeModule.initialize).not.toHaveBeenCalled();
    });

    test('leaves omitted environment to the native APNs entitlement detection', async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);

      const config: PushPlatformConfig = {
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.pushplatform.example',
      };

      await PushPlatform.initialize(config);

      expect(mockNativeModule.initialize).toHaveBeenCalledWith({
        applicationId: config.applicationId,
        url: config.url,
        debugMode: false,
      });
    });

    test('preserves the error code from the native bridge', async () => {
      mockNativeModule.initialize.mockRejectedValueOnce({
        code: 'NATIVE_INIT_FAILED',
        message: 'Initialization failed',
      });
      await expect(PushPlatform.initialize('11111111-1111-1111-1111-111111111111'))
        .rejects.toMatchObject({ code: 'NATIVE_INIT_FAILED' });
    });

    test('should handle native module initialization error', async () => {
      mockNativeModule.initialize.mockRejectedValue(
        new Error('Native initialization failed')
      );

      const config: PushPlatformConfig = {
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      };

      await expect(PushPlatform.initialize(config)).rejects.toThrow(
        'Native initialization failed'
      );
    });

    test.each([
      ['the same configuration', {}],
      ['a different configuration', { apiKey: 'another-api-key' }],
      ['an invalid configuration', { apiKey: '' }],
    ])('should succeed on repeated initialization with %s', async (_, overrides) => {
      mockNativeModule.initialize.mockResolvedValue(undefined);

      const config: PushPlatformConfig = {
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      };

      await PushPlatform.initialize(config);
      await expect(
        PushPlatform.initialize({ ...config, ...overrides })
      ).resolves.toBeUndefined();

      expect(mockNativeModule.initialize).toHaveBeenCalledTimes(1);
    });
  });

  test('serializes concurrent initialization and rejects a different scope', async () => {
    let resolve!: () => void;
    mockNativeModule.initialize.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
    const first = PushPlatform.initialize('11111111-1111-1111-1111-111111111111');
    const second = PushPlatform.initialize('11111111-1111-1111-1111-111111111111');
    await expect(PushPlatform.initialize('22222222-2222-2222-2222-222222222222')).rejects.toThrow('already configured');
    expect(mockNativeModule.initialize).toHaveBeenCalledTimes(1);
    resolve();
    await Promise.all([first, second]);
  });

  test('retries native initialization after a failed attempt', async () => {
    mockNativeModule.initialize.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    await expect(PushPlatform.initialize('11111111-1111-1111-1111-111111111111')).rejects.toThrow('offline');
    await PushPlatform.initialize('11111111-1111-1111-1111-111111111111');
    expect(mockNativeModule.initialize).toHaveBeenCalledTimes(2);
  });

  describe('Login', () => {
    beforeEach(async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);
      await PushPlatform.initialize({
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      });
    });

    test('should login with valid userId', async () => {
      mockNativeModule.login.mockResolvedValue(undefined);

      await PushPlatform.login('user-123');

      expect(mockNativeModule.login).toHaveBeenCalledWith('user-123', undefined);
      expect(mockNativeModule.login).toHaveBeenCalledTimes(1);
    });

    test('should reject login with empty userId', async () => {
      await expect(PushPlatform.login('')).rejects.toThrow(
        'userId cannot be empty'
      );

      expect(mockNativeModule.login).not.toHaveBeenCalled();
    });

    test('should reject login with non-string userId', async () => {
      await expect(PushPlatform.login(123 as any)).rejects.toThrow(
        'userId must be a string'
      );

      expect(mockNativeModule.login).not.toHaveBeenCalled();
    });

    test('should handle native module login error', async () => {
      mockNativeModule.login.mockRejectedValue(
        new Error('Login failed')
      );

      await expect(PushPlatform.login('user-123')).rejects.toThrow(
        'Login failed'
      );
    });

    test('should reject login before initialization', async () => {
      (PushPlatform as any).initialized = false;
      (PushPlatform as any)._instance = null;

      await expect(PushPlatform.login('user-123')).rejects.toThrow(
        'SDK not initialized'
      );

      expect(mockNativeModule.login).not.toHaveBeenCalled();
    });
  });

  describe('Logout', () => {
    beforeEach(async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);
      await PushPlatform.initialize({
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      });
    });

    test('should logout successfully', async () => {
      mockNativeModule.logout.mockResolvedValue(undefined);

      await PushPlatform.logout();

      expect(mockNativeModule.logout).toHaveBeenCalledWith();
      expect(mockNativeModule.logout).toHaveBeenCalledTimes(1);
    });

    test('should handle native module logout error', async () => {
      mockNativeModule.logout.mockRejectedValue(
        new Error('Logout failed')
      );

      await expect(PushPlatform.logout()).rejects.toThrow('Logout failed');
    });

    test('should reject logout before initialization', async () => {
      (PushPlatform as any).initialized = false;
      (PushPlatform as any)._instance = null;

      await expect(PushPlatform.logout()).rejects.toThrow(
        'SDK not initialized'
      );

      expect(mockNativeModule.logout).not.toHaveBeenCalled();
    });
  });

  describe('Get Installation ID', () => {
    beforeEach(async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);
      await PushPlatform.initialize({
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      });
    });

    test('should get installation ID', async () => {
      const mockInstallationId = 'installation-uuid-123';
      mockNativeModule.getInstallationId.mockResolvedValue(mockInstallationId);

      const installationId = await PushPlatform.getInstallationId();

      expect(installationId).toBe(mockInstallationId);
      expect(mockNativeModule.getInstallationId).toHaveBeenCalledTimes(1);
    });

    test('should handle native module error', async () => {
      mockNativeModule.getInstallationId.mockRejectedValue(
        new Error('Installation ID not available')
      );

      await expect(PushPlatform.getInstallationId()).rejects.toThrow(
        'Installation ID not available'
      );
    });

    test('should reject before initialization', async () => {
      (PushPlatform as any).initialized = false;
      (PushPlatform as any)._instance = null;

      await expect(PushPlatform.getInstallationId()).rejects.toThrow(
        'SDK not initialized'
      );

      expect(mockNativeModule.getInstallationId).not.toHaveBeenCalled();
    });
  });

  describe('Request Permissions', () => {
    beforeEach(async () => {
      mockNativeModule.initialize.mockResolvedValue(undefined);
      await PushPlatform.initialize({
        apiKey: 'test-api-key',
        applicationId: '11111111-1111-1111-1111-111111111111',
        url: 'https://api.test.pushplatform.example',
        environment: 'development',
      });
    });

    test('should request permissions and return granted', async () => {
      mockNativeModule.requestPermissions.mockResolvedValue(true);

      const granted = await PushPlatform.requestPermissions();

      expect(granted).toBe(true);
      expect(mockNativeModule.requestPermissions).toHaveBeenCalledTimes(1);
    });

    test('should request permissions and return denied', async () => {
      mockNativeModule.requestPermissions.mockResolvedValue(false);

      const granted = await PushPlatform.requestPermissions();

      expect(granted).toBe(false);
      expect(mockNativeModule.requestPermissions).toHaveBeenCalledTimes(1);
    });

    test('should handle native module error', async () => {
      mockNativeModule.requestPermissions.mockRejectedValue(
        new Error('Permission request failed')
      );

      await expect(PushPlatform.requestPermissions()).rejects.toThrow(
        'Permission request failed'
      );
    });

    test('should reject before initialization', async () => {
      (PushPlatform as any).initialized = false;
      (PushPlatform as any)._instance = null;

      await expect(PushPlatform.requestPermissions()).rejects.toThrow(
        'SDK not initialized'
      );

      expect(mockNativeModule.requestPermissions).not.toHaveBeenCalled();
    });
  });
});
