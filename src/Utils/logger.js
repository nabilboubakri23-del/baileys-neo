// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
const noop = () => {};

const silentLogger = Object.freeze({
    trace: noop,
    debug: noop,
    info: noop,
    warn: noop,
    error: noop,
    child: () => silentLogger
});

/**
 * Normalize a Pino-style logger to Baileys' logger interface. Missing methods are
 * no-ops, and child loggers that are absent or invalid fall back to the same logger.
 */
export const normalizeLogger = (logger) => {
    if (!logger || (typeof logger !== 'object' && typeof logger !== 'function')) {
        return silentLogger;
    }
    if (['trace', 'debug', 'info', 'warn', 'error', 'child'].every(method => typeof logger[method] === 'function')) {
        return logger;
    }
    const normalized = {};
    for (const method of ['trace', 'debug', 'info', 'warn', 'error']) {
        const implementation = logger[method];
        normalized[method] = typeof implementation === 'function'
            ? (...args) => implementation.apply(logger, args)
            : noop;
    }
    normalized.child = (bindings) => {
        if (typeof logger.child !== 'function') {
            return normalized;
        }
        try {
            const child = logger.child.call(logger, bindings);
            return child && typeof child === 'object' ? normalizeLogger(child) : normalized;
        }
        catch {
            return normalized;
        }
    };
    if (typeof logger.level === 'string') {
        normalized.level = logger.level;
    }
    return normalized;
};

/** Create a logger that writes to a console-compatible object. */
export const createConsoleLogger = (target = console) => {
    const methods = {};
    for (const method of ['trace', 'debug', 'info', 'warn', 'error']) {
        const implementation = typeof target?.[method] === 'function' ? target[method] : target?.log;
        methods[method] = typeof implementation === 'function'
            ? (...args) => {
                const fn = implementation.bind(target);
                if (args.length > 1 && args[0] && typeof args[0] === 'object') {
                    fn(args[1], args[0]);
                }
                else {
                    fn(...args);
                }
            }
            : noop;
    }
    methods.child = () => methods;
    return methods;
};

/**
 * Adapt a Winston logger to the Pino argument convention used internally:
 * Winston receives (message, metadata), while Baileys calls (metadata, message).
 */
export const createWinstonLogger = (winstonLogger) => {
    const methods = {};
    for (const method of ['trace', 'debug', 'info', 'warn', 'error']) {
        const implementation = winstonLogger?.[method];
        methods[method] = typeof implementation === 'function'
            ? (...args) => {
                if (args.length > 1 && args[0] && typeof args[0] === 'object') {
                    implementation.call(winstonLogger, args[1], args[0]);
                }
                else {
                    implementation.apply(winstonLogger, args);
                }
            }
            : noop;
    }
    methods.child = (bindings) => {
        if (typeof winstonLogger?.child !== 'function') {
            return methods;
        }
        return createWinstonLogger(winstonLogger.child(bindings));
    };
    if (typeof winstonLogger?.level === 'string') {
        methods.level = winstonLogger.level;
    }
    return methods;
};

export { silentLogger };
export default silentLogger;
