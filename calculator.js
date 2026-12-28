/**
 * RPN Calculator Core Engine
 * Reverse Polish Notation scientific calculator matching original C# RPN_Calculator logic
 * with full command dispatch dictionary, multi-base fractional arithmetic,
 * multi-level Undo/Redo stack, engineering constants, and state persistence.
 */

class RPNStack {
    constructor() {
        this.items = [];
        this.lastX = null;
    }

    static isValidVal(val) {
        return (typeof val === 'number' && !Number.isNaN(val)) || typeof val === 'bigint';
    }

    push(val) {
        if (RPNStack.isValidVal(val)) {
            this.items.push(val);
        }
    }

    pop() {
        if (this.items.length === 0) return 0;
        return this.items.pop();
    }

    peek() {
        if (this.items.length === 0) return 0;
        return this.items[this.items.length - 1];
    }

    clear() {
        this.items = [];
    }

    drop() {
        if (this.items.length > 0) {
            this.items.pop();
        }
    }

    swap() {
        if (this.items.length >= 2) {
            const y = this.items[this.items.length - 2];
            const x = this.items[this.items.length - 1];
            this.items[this.items.length - 2] = x;
            this.items[this.items.length - 1] = y;
        }
    }

    rotateUp() {
        if (this.items.length > 1) {
            const top = this.items.pop();
            this.items.unshift(top);
        }
    }

    rotateDown() {
        if (this.items.length > 1) {
            const bottom = this.items.shift();
            this.items.push(bottom);
        }
    }

    dup() {
        if (this.items.length > 0) {
            this.items.push(this.peek());
        }
    }

    get count() {
        return this.items.length;
    }

    get(index) {
        return this.items[index];
    }
}

class RPNCalculatorEngine {
    constructor() {
        this.stack = new RPNStack();
        this.history = [];
        this.undoStack = [];
        this.redoStack = [];
        this.maxUndoSteps = 50;

        this.angleUnit = 'DEG'; // DEG, RAD, GRAD
        this.numberBase = 'DEC'; // DEC, HEX, BIN, OCT
        this.displayType = 'Standard'; // Standard, Fixed, Scientific, Engineering, Grouped
        this.decimalPlaces = 4;
        this.isHyperbolic = false;
        this.registers = {}; // STO/RCL memory registers 0-9
        this.wordSize = 32; // Programmer mode: 8, 16, 32, 64
        this.isSignedInt = false; // Programmer mode: unsigned vs signed 2's complement
        this.stackMode = 'UNLIMITED'; // 'UNLIMITED' (HP-48 entry buffer) | 'XYZT' (Classic 4-level HP-42S)
        this.stackLiftDisabled = false;

        // Engineering & Physical Constants Catalog (CODATA / NIST)
        this.constantsCatalog = [
            { cmd: 'CONST_PI', alias: 'PI', symbol: 'π', name: 'Archimedes Constant (Pi)', value: Math.PI, unit: 'rad' },
            { cmd: 'CONST_E', alias: 'E', symbol: 'e', name: "Euler's Number", value: Math.E, unit: '' },
            { cmd: 'CONST_PHI', alias: 'PHI', symbol: 'φ', name: 'Golden Ratio', value: 1.618033988749895, unit: '' },
            { cmd: 'CONST_C', alias: 'C_LIGHT', symbol: 'c', name: 'Speed of Light in Vacuum', value: 299792458, unit: 'm/s' },
            { cmd: 'CONST_G', alias: 'G_GRAV', symbol: 'g', name: 'Standard Acceleration of Gravity', value: 9.80665, unit: 'm/s²' },
            { cmd: 'CONST_BIG_G', alias: 'BIG_G', symbol: 'G', name: 'Newtonian Gravitational Constant', value: 6.67430e-11, unit: 'm³/(kg·s²)' },
            { cmd: 'CONST_H', alias: 'PLANCK', symbol: 'h', name: 'Planck Constant', value: 6.62607015e-34, unit: 'J·s' },
            { cmd: 'CONST_KB', alias: 'BOLTZMANN', symbol: 'k_B', name: 'Boltzmann Constant', value: 1.380649e-23, unit: 'J/K' },
            { cmd: 'CONST_NA', alias: 'AVOGADRO', symbol: 'N_A', name: 'Avogadro Constant', value: 6.02214076e23, unit: 'mol⁻¹' },
            { cmd: 'CONST_QE', alias: 'Q_ELEM', symbol: 'q_e', name: 'Elementary Charge', value: 1.602176634e-19, unit: 'C' },
            { cmd: 'CONST_ME', alias: 'M_ELEC', symbol: 'm_e', name: 'Electron Mass', value: 9.1093837015e-31, unit: 'kg' },
            { cmd: 'CONST_EPS0', alias: 'EPS0', symbol: 'ε₀', name: 'Vacuum Electric Permittivity', value: 8.8541878128e-12, unit: 'F/m' },
            { cmd: 'CONST_R', alias: 'GAS_R', symbol: 'R', name: 'Molar Gas Constant', value: 8.314462618, unit: 'J/(mol·K)' }
        ];

        // Dimensional Engineering Unit Conversions Catalog
        this.unitConversions = [
            // Length
            { id: 'IN_MM', category: 'Length', label: 'Inches → Millimeters', from: 'in', to: 'mm', fn: (x) => x * 25.4 },
            { id: 'MM_IN', category: 'Length', label: 'Millimeters → Inches', from: 'mm', to: 'in', fn: (x) => x / 25.4 },
            { id: 'FT_M', category: 'Length', label: 'Feet → Meters', from: 'ft', to: 'm', fn: (x) => x * 0.3048 },
            { id: 'M_FT', category: 'Length', label: 'Meters → Feet', from: 'm', to: 'ft', fn: (x) => x / 0.3048 },
            { id: 'MIL_MM', category: 'Length', label: 'Mils (thou) → Millimeters', from: 'mil', to: 'mm', fn: (x) => x * 0.0254 },
            { id: 'MM_MIL', category: 'Length', label: 'Millimeters → Mils (thou)', from: 'mm', to: 'mil', fn: (x) => x / 0.0254 },
            { id: 'MI_KM', category: 'Length', label: 'Miles → Kilometers', from: 'mi', to: 'km', fn: (x) => x * 1.609344 },
            { id: 'KM_MI', category: 'Length', label: 'Kilometers → Miles', from: 'km', to: 'mi', fn: (x) => x / 1.609344 },
            { id: 'NM_KM', category: 'Length', label: 'Nautical Miles → Kilometers', from: 'nmi', to: 'km', fn: (x) => x * 1.852 },
            { id: 'KM_NM', category: 'Length', label: 'Kilometers → Nautical Miles', from: 'km', to: 'nmi', fn: (x) => x / 1.852 },

            // Pressure
            { id: 'PSI_BAR', category: 'Pressure', label: 'PSI → Bar', from: 'psi', to: 'bar', fn: (x) => x * 0.06894757293168361 },
            { id: 'BAR_PSI', category: 'Pressure', label: 'Bar → PSI', from: 'bar', to: 'psi', fn: (x) => x / 0.06894757293168361 },
            { id: 'PSI_KPA', category: 'Pressure', label: 'PSI → Kilopascals', from: 'psi', to: 'kPa', fn: (x) => x * 6.894757293168361 },
            { id: 'KPA_PSI', category: 'Pressure', label: 'Kilopascals → PSI', from: 'kPa', to: 'psi', fn: (x) => x / 6.894757293168361 },
            { id: 'ATM_KPA', category: 'Pressure', label: 'Atmospheres → Kilopascals', from: 'atm', to: 'kPa', fn: (x) => x * 101.325 },
            { id: 'KPA_ATM', category: 'Pressure', label: 'Kilopascals → Atmospheres', from: 'kPa', to: 'atm', fn: (x) => x / 101.325 },
            { id: 'BAR_PA', category: 'Pressure', label: 'Bar → Pascals', from: 'bar', to: 'Pa', fn: (x) => x * 100000 },
            { id: 'PA_BAR', category: 'Pressure', label: 'Pascals → Bar', from: 'Pa', to: 'bar', fn: (x) => x / 100000 },

            // RF / Power
            { id: 'DBM_MW', category: 'RF / Power', label: 'dBm → Milliwatts', from: 'dBm', to: 'mW', fn: (x) => Math.pow(10, x / 10) },
            { id: 'MW_DBM', category: 'RF / Power', label: 'Milliwatts → dBm', from: 'mW', to: 'dBm', domainCheck: (x) => x > 0 ? null : 'Power must be > 0 for dBm', fn: (x) => 10 * Math.log10(x) },
            { id: 'DBM_W', category: 'RF / Power', label: 'dBm → Watts', from: 'dBm', to: 'W', fn: (x) => Math.pow(10, (x - 30) / 10) },
            { id: 'W_DBM', category: 'RF / Power', label: 'Watts → dBm', from: 'W', to: 'dBm', domainCheck: (x) => x > 0 ? null : 'Power must be > 0 for dBm', fn: (x) => 10 * Math.log10(x * 1000) },
            { id: 'HP_KW', category: 'RF / Power', label: 'Horsepower → Kilowatts', from: 'hp', to: 'kW', fn: (x) => x * 0.7456998715822702 },
            { id: 'KW_HP', category: 'RF / Power', label: 'Kilowatts → Horsepower', from: 'kW', to: 'hp', fn: (x) => x / 0.7456998715822702 },
            { id: 'W_BTUH', category: 'RF / Power', label: 'Watts → BTU/hr', from: 'W', to: 'BTU/h', fn: (x) => x * 3.412141633 },
            { id: 'BTUH_W', category: 'RF / Power', label: 'BTU/hr → Watts', from: 'BTU/h', to: 'W', fn: (x) => x / 3.412141633 },

            // Energy
            { id: 'J_EV', category: 'Energy', label: 'Joules → Electron-volts', from: 'J', to: 'eV', fn: (x) => x / 1.602176634e-19 },
            { id: 'EV_J', category: 'Energy', label: 'Electron-volts → Joules', from: 'eV', to: 'J', fn: (x) => x * 1.602176634e-19 },
            { id: 'KWH_MJ', category: 'Energy', label: 'Kilowatt-hours → Megajoules', from: 'kWh', to: 'MJ', fn: (x) => x * 3.6 },
            { id: 'MJ_KWH', category: 'Energy', label: 'Megajoules → Kilowatt-hours', from: 'MJ', to: 'kWh', fn: (x) => x / 3.6 },
            { id: 'BTU_KJ', category: 'Energy', label: 'BTU → Kilojoules', from: 'BTU', to: 'kJ', fn: (x) => x * 1.05505585262 },
            { id: 'KJ_BTU', category: 'Energy', label: 'Kilojoules → BTU', from: 'kJ', to: 'BTU', fn: (x) => x / 1.05505585262 },
            { id: 'CAL_J', category: 'Energy', label: 'Calories (th) → Joules', from: 'cal', to: 'J', fn: (x) => x * 4.184 },
            { id: 'J_CAL', category: 'Energy', label: 'Joules → Calories (th)', from: 'J', to: 'cal', fn: (x) => x / 4.184 },

            // Temperature
            { id: 'C_F', category: 'Temperature', label: 'Celsius → Fahrenheit', from: '°C', to: '°F', fn: (x) => (x * 9) / 5 + 32 },
            { id: 'F_C', category: 'Temperature', label: 'Fahrenheit → Celsius', from: '°F', to: '°C', fn: (x) => ((x - 32) * 5) / 9 },
            { id: 'C_K', category: 'Temperature', label: 'Celsius → Kelvin', from: '°C', to: 'K', fn: (x) => x + 273.15 },
            { id: 'K_C', category: 'Temperature', label: 'Kelvin → Celsius', from: 'K', to: '°C', fn: (x) => x - 273.15 },
            { id: 'F_K', category: 'Temperature', label: 'Fahrenheit → Kelvin', from: '°F', to: 'K', fn: (x) => ((x - 32) * 5) / 9 + 273.15 },
            { id: 'K_F', category: 'Temperature', label: 'Kelvin → Fahrenheit', from: 'K', to: '°F', fn: (x) => ((x - 273.15) * 9) / 5 + 32 },

            // Speed / Freq
            { id: 'RPM_RADS', category: 'Speed / Freq', label: 'RPM → rad/s', from: 'RPM', to: 'rad/s', fn: (x) => (x * 2 * Math.PI) / 60 },
            { id: 'RADS_RPM', category: 'Speed / Freq', label: 'rad/s → RPM', from: 'rad/s', to: 'RPM', fn: (x) => (x * 60) / (2 * Math.PI) },
            { id: 'HZ_RADS', category: 'Speed / Freq', label: 'Hz → rad/s', from: 'Hz', to: 'rad/s', fn: (x) => x * 2 * Math.PI },
            { id: 'RADS_HZ', category: 'Speed / Freq', label: 'rad/s → Hz', from: 'rad/s', to: 'Hz', fn: (x) => x / (2 * Math.PI) },
            { id: 'MPH_KPH', category: 'Speed / Freq', label: 'mph → km/h', from: 'mph', to: 'km/h', fn: (x) => x * 1.609344 },
            { id: 'KPH_MPH', category: 'Speed / Freq', label: 'km/h → mph', from: 'km/h', to: 'mph', fn: (x) => x / 1.609344 },

            // Data
            { id: 'MIB_MB', category: 'Data', label: 'MiB → MB (decimal)', from: 'MiB', to: 'MB', fn: (x) => x * 1.048576 },
            { id: 'MB_MIB', category: 'Data', label: 'MB (decimal) → MiB', from: 'MB', to: 'MiB', fn: (x) => x / 1.048576 },
            { id: 'GIB_GB', category: 'Data', label: 'GiB → GB (decimal)', from: 'GiB', to: 'GB', fn: (x) => x * 1.073741824 },
            { id: 'GB_GIB', category: 'Data', label: 'GB (decimal) → GiB', from: 'GB', to: 'GiB', fn: (x) => x / 1.073741824 },
            { id: 'B_BITS', category: 'Data', label: 'Bytes → Bits', from: 'B', to: 'bit', fn: (x) => x * 8 },
            { id: 'BITS_B', category: 'Data', label: 'Bits → Bytes', from: 'bit', to: 'B', fn: (x) => x / 8 },

            // Mass / Force
            { id: 'LB_KG', category: 'Mass / Force', label: 'Pounds → Kilograms', from: 'lb', to: 'kg', fn: (x) => x * 0.45359237 },
            { id: 'KG_LB', category: 'Mass / Force', label: 'Kilograms → Pounds', from: 'kg', to: 'lb', fn: (x) => x / 0.45359237 },
            { id: 'OZ_G', category: 'Mass / Force', label: 'Ounces → Grams', from: 'oz', to: 'g', fn: (x) => x * 28.349523125 },
            { id: 'G_OZ', category: 'Mass / Force', label: 'Grams → Ounces', from: 'g', to: 'oz', fn: (x) => x / 28.349523125 },
            { id: 'LBF_N', category: 'Mass / Force', label: 'Pound-force → Newtons', from: 'lbf', to: 'N', fn: (x) => x * 4.4482216152605 },
            { id: 'N_LBF', category: 'Mass / Force', label: 'Newtons → Pound-force', from: 'N', to: 'lbf', fn: (x) => x / 4.4482216152605 }
        ];

        // Command alias dictionary
        this.commandAliases = {
            // Arithmetic
            '+': 'ADD', 'ADD': 'ADD', 'PLUS': 'ADD',
            '-': 'SUB', 'SUB': 'SUB', 'SUBTRACT': 'SUB', 'MINUS': 'SUB',
            '*': 'MULT', '×': 'MULT', 'MULT': 'MULT', 'MULTIPLY': 'MULT', 'TIMES': 'MULT',
            '/': 'DIV', '÷': 'DIV', 'DIV': 'DIV', 'DIVIDE': 'DIV',
            'MOD': 'MOD', '%': 'MOD', 'MODULO': 'MOD',
            'RMD': 'RMD', 'REM': 'RMD', 'REMAINDER': 'RMD',
            '+/-': 'NEG', 'NEG': 'NEG', 'NEGATE': 'NEG', 'CHS': 'NEG',
            '1/X': 'INV', 'INV': 'INV', 'RECIP': 'INV', 'RECIPROCAL': 'INV',
            'ABS': 'ABS',

            // Powers & Roots
            'SQ': 'SQ', 'SQR': 'SQ', 'SQUARE': 'SQ', 'X^2': 'SQ', 'X2': 'SQ', 'X²': 'SQ',
            'CUBE': 'CUBE', 'X^3': 'CUBE', 'X3': 'CUBE', 'X³': 'CUBE',
            'SQRT': 'SQRT', 'ROOT2': 'SQRT', '√': 'SQRT', '√X': 'SQRT',
            'CBRT': 'CBRT', 'ROOT3': 'CBRT', '3√X': 'CBRT', '³√X': 'CBRT', '³√': 'CBRT',
            'POW': 'POW', 'Y^X': 'POW', 'YX': 'POW', 'POWER': 'POW', '^': 'POW', 'Yˣ': 'POW',
            'XROOT': 'XROOT', 'ROOT': 'XROOT', 'ˣ√Y': 'XROOT', 'X_ROOT_Y': 'XROOT',
            '10^X': 'POW10', 'POW10': 'POW10', '10ˣ': 'POW10',
            '2^X': 'POW2', 'POW2': 'POW2', '2ˣ': 'POW2',
            'E^X': 'POWE', 'POWE': 'POWE', 'Eˣ': 'POWE', 'EXP': 'POWE',

            // Logarithms
            'LOG': 'LOG10', 'LOG10': 'LOG10',
            'LOG2': 'LOG2',
            'LN': 'LN', 'LOGN': 'LN',

            // Factorial, Combinatorics & Number Theory
            'FACT': 'FACT', 'FACTORIAL': 'FACT', 'X!': 'FACT', '!': 'FACT', 'N!': 'FACT',
            'NCR': 'NCR', 'COMB': 'NCR',
            'NPR': 'NPR', 'PERM': 'NPR',
            'GCD': 'GCD', 'HCF': 'GCD',
            'LCM': 'LCM',

            // Memory (M0 Quick Memory)
            'MS': 'M_STORE', 'M_STORE': 'M_STORE',
            'MR': 'M_RECALL', 'M_RECALL': 'M_RECALL',
            'M+': 'M_ADD', 'M_ADD': 'M_ADD',
            'M-': 'M_SUB', 'M_SUB': 'M_SUB',
            'MC': 'M_CLEAR', 'M_CLEAR': 'M_CLEAR',

            // Constants
            'PI': 'PI', 'π': 'PI', 'CONST_PI': 'PI',
            'E': 'E', 'CONST_E': 'E',
            'PHI': 'CONST_PHI', 'φ': 'CONST_PHI', 'CONST_PHI': 'CONST_PHI',
            'C_LIGHT': 'CONST_C', 'CONST_C': 'CONST_C',
            'G_GRAV': 'CONST_G', 'CONST_G': 'CONST_G',
            'BIG_G': 'CONST_BIG_G', 'CONST_BIG_G': 'CONST_BIG_G',
            'PLANCK': 'CONST_H', 'CONST_H': 'CONST_H',
            'BOLTZMANN': 'CONST_KB', 'CONST_KB': 'CONST_KB',
            'AVOGADRO': 'CONST_NA', 'NA': 'CONST_NA', 'CONST_NA': 'CONST_NA',
            'Q_ELEM': 'CONST_QE', 'CONST_QE': 'CONST_QE',
            'M_ELEC': 'CONST_ME', 'CONST_ME': 'CONST_ME',
            'EPS0': 'CONST_EPS0', 'CONST_EPS0': 'CONST_EPS0',
            'GAS_R': 'CONST_R', 'CONST_R': 'CONST_R',
            'RAND': 'RAND', 'RANDOM': 'RAND',

            // Trigonometry & Angle/Format Conversions
            'SIN': 'SIN', 'SINH': 'SINH',
            'COS': 'COS', 'COSH': 'COSH',
            'TAN': 'TAN', 'TANH': 'TANH',
            'ASIN': 'ASIN', 'ASINH': 'ASINH', 'ARSINH': 'ASINH', 'ARCSIN': 'ASIN',
            'ACOS': 'ACOS', 'ACOSH': 'ACOSH', 'ARCOSH': 'ACOSH', 'ARCCOS': 'ACOS',
            'ATAN': 'ATAN', 'ATANH': 'ATANH', 'ARTANH': 'ATANH', 'ARCTAN': 'ATAN',
            'DRG>': 'DRG_CONV', 'DRG_CONV': 'DRG_CONV', 'DRGCONV': 'DRG_CONV',
            '->FRAC': 'TO_FRAC', '→FRAC': 'TO_FRAC', 'TO_FRAC': 'TO_FRAC', 'FRAC': 'TO_FRAC',
            '->DMS': 'TO_DMS', '→DMS': 'TO_DMS', 'TO_DMS': 'TO_DMS', '->HMS': 'TO_DMS', '→HMS': 'TO_DMS',
            'DMS->': 'FROM_DMS', 'DMS→': 'FROM_DMS', 'FROM_DMS': 'FROM_DMS', 'HMS->': 'FROM_DMS', 'HMS→': 'FROM_DMS',

            // Programmer Bitwise Operations
            'NAND': 'NAND',
            'NOR': 'NOR',
            'XNOR': 'XNOR', 'NXOR': 'XNOR',
            'LSR': 'LSR',
            'ASR': 'ASR',
            'ROL': 'ROL', 'RL': 'ROL',
            'ROR': 'ROR', 'RR': 'ROR',
            'BSWAP': 'BSWAP',

            // Stack Operations
            'ENTER': 'ENTER',
            'SWAP': 'SWAP',
            'DROP': 'DROP',
            'DUP': 'DUP', 'DUPLICATE': 'DUP',
            'ROLL_UP': 'ROLL_UP', 'ROLLUP': 'ROLL_UP', 'ROTATEUP': 'ROLL_UP', 'UP': 'ROLL_UP', '▲ ROLL': 'ROLL_UP',
            'ROLL_DOWN': 'ROLL_DOWN', 'ROLLDOWN': 'ROLL_DOWN', 'ROTATEDOWN': 'ROLL_DOWN', 'DOWN': 'ROLL_DOWN', '▼ ROLL': 'ROLL_DOWN',
            'LAST': 'LASTX', 'LASTX': 'LASTX', 'LAST X': 'LASTX', 'ANS': 'LASTX',
            'CLR': 'CLR', 'CLEAR': 'CLR',
            'CLA': 'CLA', 'CLEARALL': 'CLA', 'CLEAR_ALL': 'CLA',
            'HYP': 'HYP',

            // Aggregate Stack Operations
            'SUM': 'SUM', 'Σ': 'SUM',
            'MEAN': 'MEAN', 'AVG': 'MEAN',
            'STD_S': 'STD_S', 'STDS': 'STD_S', 'SDEV': 'STD_S', 'STDDEV': 'STD_S',
            'STD_P': 'STD_P', 'STDP': 'STD_P', 'SIGMA': 'STD_P',

            // Undo / Redo
            'UNDO': 'UNDO',
            'REDO': 'REDO'
        };
    }

    /**
     * Save current stack, lastX, stack mode, and registers snapshot before mutating state
     */
    saveSnapshot() {
        this.undoStack.push({
            items: [...this.stack.items],
            lastX: this.stack.lastX,
            registers: { ...this.registers },
            stackMode: this.stackMode,
            stackLiftDisabled: this.stackLiftDisabled
        });
        if (this.undoStack.length > this.maxUndoSteps) {
            this.undoStack.shift();
        }
        this.redoStack = [];
    }

    /**
     * Validate a stack/register value (finite number or BigInt)
     */
    isValidStackVal(val) {
        return (typeof val === 'number' && Number.isFinite(val)) || typeof val === 'bigint';
    }

    /**
     * Keep safe integers as Number for backward compatibility, preserve >53-bit integers as exact BigInt
     */
    normalizeStackValue(val) {
        if (typeof val === 'bigint') {
            if (val >= BigInt(Number.MIN_SAFE_INTEGER) && val <= BigInt(Number.MAX_SAFE_INTEGER)) {
                return Number(val);
            }
            return val;
        }
        if (typeof val === 'number') {
            return this.cleanFloat(val);
        }
        return val;
    }

    toFloat(val) {
        return typeof val === 'bigint' ? Number(val) : val;
    }

    serializeVal(val) {
        return typeof val === 'bigint' ? '__bi:' + val.toString(10) : val;
    }

    deserializeVal(val, requireFinite = false) {
        if (typeof val === 'string' && val.startsWith('__bi:')) {
            try {
                return this.normalizeStackValue(BigInt(val.slice(5)));
            } catch (e) {
                return null;
            }
        }
        if (typeof val === 'number' && (requireFinite ? Number.isFinite(val) : !Number.isNaN(val))) {
            return val;
        }
        return null;
    }

    serializeRegisters(regs) {
        const out = {};
        if (!regs || typeof regs !== 'object') return out;
        for (const [k, v] of Object.entries(regs)) {
            if (this.isValidStackVal(v)) {
                out[k] = this.serializeVal(v);
            }
        }
        return out;
    }

    deserializeRegisters(regs, digitsOnly = false) {
        const out = {};
        if (!regs || typeof regs !== 'object') return out;
        for (const [k, v] of Object.entries(regs)) {
            if (digitsOnly && !/^[0-9]$/.test(k)) continue;
            const d = this.deserializeVal(v, digitsOnly);
            if (d !== null) out[k] = d;
        }
        return out;
    }

    /**
     * Switch between 'UNLIMITED' (HP-48 entry buffer) and 'XYZT' (classic 4-level HP-42S) stack modes
     */
    setStackMode(mode) {
        if (mode !== 'UNLIMITED' && mode !== 'XYZT') {
            return { success: false, error: `Unknown stack mode: ${mode}` };
        }
        if (mode === this.stackMode) {
            return { success: true };
        }
        this.saveSnapshot();
        if (mode === 'XYZT') {
            this.stackMode = 'XYZT';
            if (this.stack.items.length === 0) {
                this.stack.items = [0, 0, 0, 0];
                this.stackLiftDisabled = true;
            } else {
                const top4 = this.stack.items.slice(-4);
                while (top4.length < 4) top4.unshift(0);
                this.stack.items = top4;
                this.stackLiftDisabled = false;
            }
        } else {
            this.stackMode = 'UNLIMITED';
            this.stackLiftDisabled = false;
            if (this.stack.items.every(v => v === 0)) {
                this.stack.items = [];
            } else {
                while (this.stack.items.length > 1 && this.stack.items[0] === 0) {
                    this.stack.items.shift();
                }
            }
        }
        return { success: true };
    }

    /**
     * Ensure stack.items has exact length 4 ([T, Z, Y, X]) in XYZT mode
     */
    ensureXYZT() {
        if (this.stackMode !== 'XYZT') return;
        if (this.stack.items.length > 4) {
            this.stack.items = this.stack.items.slice(-4);
        }
        while (this.stack.items.length < 4) {
            this.stack.items.unshift(0);
        }
    }

    /**
     * Push an operand respecting stack mode and stackLiftDisabled
     */
    pushOperand(val) {
        if (!RPNStack.isValidVal(val)) return false;
        if (this.stackMode === 'XYZT') {
            this.ensureXYZT();
            if (this.stackLiftDisabled) {
                this.stack.items[3] = val;
            } else {
                this.stack.items.shift();
                this.stack.items.push(val);
            }
            this.stackLiftDisabled = false;
        } else {
            this.stack.push(val);
        }
        return true;
    }

    /**
     * Pop X operand respecting XYZT T-register replication on drop
     */
    popOperand() {
        if (this.stackMode === 'XYZT') {
            this.ensureXYZT();
            const x = this.stack.items.pop();
            const t = this.stack.items[0];
            this.stack.items.unshift(t);
            this.stackLiftDisabled = false;
            return x;
        }
        return this.stack.pop();
    }

    /**
     * Check whether the stack has at least n operands available
     */
    hasArgs(n) {
        if (this.stackMode === 'XYZT') {
            this.ensureXYZT();
            return true;
        }
        return this.stack.count >= n;
    }

    /**
     * Push a value onto the stack with Undo support
     */
    pushValue(val) {
        if (RPNStack.isValidVal(val)) {
            this.saveSnapshot();
            this.pushOperand(this.normalizeStackValue(val));
            return true;
        }
        return false;
    }

    /**
     * Drop top of stack with Undo support
     */
    dropTop() {
        if (this.stackMode === 'XYZT') {
            this.saveSnapshot();
            this.popOperand();
            return true;
        }
        if (this.stack.count > 0) {
            this.saveSnapshot();
            this.stack.drop();
            return true;
        }
        return false;
    }

    undo() {
        if (this.undoStack.length === 0) {
            return { success: false, error: 'Nothing to undo' };
        }
        const prev = this.undoStack.pop();
        const redoSnap = {
            items: [...this.stack.items],
            lastX: this.stack.lastX,
            registers: { ...this.registers },
            stackMode: this.stackMode,
            stackLiftDisabled: this.stackLiftDisabled
        };
        if ('angleUnit' in prev) {
            redoSnap.angleUnit = this.angleUnit;
            this.angleUnit = prev.angleUnit;
        }
        this.redoStack.push(redoSnap);
        this.stack.items = [...prev.items];
        this.stack.lastX = prev.lastX;
        if (prev.registers && typeof prev.registers === 'object') {
            this.registers = { ...prev.registers };
        }
        if (prev.stackMode === 'UNLIMITED' || prev.stackMode === 'XYZT') {
            this.stackMode = prev.stackMode;
        }
        this.stackLiftDisabled = Boolean(prev.stackLiftDisabled);
        return { success: true };
    }

    redo() {
        if (this.redoStack.length === 0) {
            return { success: false, error: 'Nothing to redo' };
        }
        const next = this.redoStack.pop();
        const undoSnap = {
            items: [...this.stack.items],
            lastX: this.stack.lastX,
            registers: { ...this.registers },
            stackMode: this.stackMode,
            stackLiftDisabled: this.stackLiftDisabled
        };
        if ('angleUnit' in next) {
            undoSnap.angleUnit = this.angleUnit;
            this.angleUnit = next.angleUnit;
        }
        this.undoStack.push(undoSnap);
        this.stack.items = [...next.items];
        this.stack.lastX = next.lastX;
        if (next.registers && typeof next.registers === 'object') {
            this.registers = { ...next.registers };
        }
        if (next.stackMode === 'UNLIMITED' || next.stackMode === 'XYZT') {
            this.stackMode = next.stackMode;
        }
        this.stackLiftDisabled = Boolean(next.stackLiftDisabled);
        return { success: true };
    }

    /**
     * Serialize engine state for localStorage / Native App persistence
     */
    toJSON() {
        const serSnap = (s) => ({
            ...s,
            items: (s.items || []).map(v => this.serializeVal(v)),
            lastX: s.lastX !== null && s.lastX !== undefined ? this.serializeVal(s.lastX) : null,
            registers: this.serializeRegisters(s.registers)
        });
        return {
            items: this.stack.items.map(v => this.serializeVal(v)),
            lastX: this.stack.lastX !== null && this.stack.lastX !== undefined ? this.serializeVal(this.stack.lastX) : null,
            history: this.history.slice(0, 200).map(h => ({
                ...h,
                rawResult: h && h.rawResult !== null && h.rawResult !== undefined ? this.serializeVal(h.rawResult) : null
            })),
            undoStack: this.undoStack.slice(-25).map(serSnap),
            redoStack: this.redoStack.slice(-25).map(serSnap),
            angleUnit: this.angleUnit,
            numberBase: this.numberBase,
            displayType: this.displayType,
            decimalPlaces: this.decimalPlaces,
            registers: this.serializeRegisters(this.registers),
            wordSize: this.wordSize,
            isSignedInt: this.isSignedInt,
            stackMode: this.stackMode,
            stackLiftDisabled: this.stackLiftDisabled
        };
    }

    /**
     * Restore engine state from JSON object
     */
    fromJSON(data) {
        if (!data || typeof data !== 'object') return false;
        const deserSnap = (s) => ({
            ...s,
            items: s.items.map(v => this.deserializeVal(v)).filter(v => v !== null),
            lastX: this.deserializeVal(s.lastX),
            registers: this.deserializeRegisters(s.registers)
        });
        if (Array.isArray(data.items)) {
            this.stack.items = data.items.map(v => this.deserializeVal(v)).filter(v => v !== null);
        }
        const dLastX = this.deserializeVal(data.lastX);
        this.stack.lastX = dLastX !== null ? dLastX : null;
        if (Array.isArray(data.history)) {
            this.history = data.history.map(h => {
                if (!h || typeof h !== 'object') return h;
                return { ...h, rawResult: this.deserializeVal(h.rawResult) };
            });
        }
        if (Array.isArray(data.undoStack)) {
            this.undoStack = data.undoStack.filter(s => s && Array.isArray(s.items)).map(deserSnap);
        }
        if (Array.isArray(data.redoStack)) {
            this.redoStack = data.redoStack.filter(s => s && Array.isArray(s.items)).map(deserSnap);
        }
        if (data.angleUnit && ['DEG', 'RAD', 'GRAD'].includes(data.angleUnit)) {
            this.angleUnit = data.angleUnit;
        }
        if (data.numberBase && ['DEC', 'HEX', 'BIN', 'OCT'].includes(data.numberBase)) {
            this.numberBase = data.numberBase;
        }
        if (data.displayType && ['Standard', 'Fixed', 'Scientific', 'Engineering', 'Grouped'].includes(data.displayType)) {
            this.displayType = data.displayType;
        }
        if (typeof data.decimalPlaces === 'number' && data.decimalPlaces >= 0 && data.decimalPlaces <= 15) {
            this.decimalPlaces = data.decimalPlaces;
        }
        if (data.registers && typeof data.registers === 'object') {
            this.registers = this.deserializeRegisters(data.registers);
        }
        if ([8, 16, 32, 64].includes(data.wordSize)) {
            this.wordSize = data.wordSize;
        }
        if (typeof data.isSignedInt === 'boolean') {
            this.isSignedInt = data.isSignedInt;
        }
        if (data.stackMode === 'UNLIMITED' || data.stackMode === 'XYZT') {
            this.stackMode = data.stackMode;
        }
        if (typeof data.stackLiftDisabled === 'boolean') {
            this.stackLiftDisabled = data.stackLiftDisabled;
        }
        if (this.stackMode === 'XYZT') {
            this.ensureXYZT();
        }
        return true;
    }

    /**
     * Compact shareable state payload for URL hash links (#s=...)
     */
    exportShareData() {
        return {
            v: 1,
            items: this.stack.items.slice(-50).map(v => this.serializeVal(v)),
            angleUnit: this.angleUnit,
            numberBase: this.numberBase,
            displayType: this.displayType,
            decimalPlaces: this.decimalPlaces,
            wordSize: this.wordSize,
            isSignedInt: this.isSignedInt,
            stackMode: this.stackMode,
            stackLiftDisabled: this.stackLiftDisabled,
            registers: this.serializeRegisters(this.registers),
            history: this.history.slice(0, 25).map(h => ({
                ...h,
                rawResult: h && h.rawResult !== null && h.rawResult !== undefined ? this.serializeVal(h.rawResult) : null
            }))
        };
    }

    importShareData(data) {
        if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return false;
        this.saveSnapshot();
        this.stack.items = data.items.map(v => this.deserializeVal(v, true)).filter(v => v !== null);
        if (data.angleUnit && ['DEG', 'RAD', 'GRAD'].includes(data.angleUnit)) {
            this.angleUnit = data.angleUnit;
        }
        if (data.numberBase && ['DEC', 'HEX', 'BIN', 'OCT'].includes(data.numberBase)) {
            this.numberBase = data.numberBase;
        }
        if (data.displayType && ['Standard', 'Fixed', 'Scientific', 'Engineering', 'Grouped'].includes(data.displayType)) {
            this.displayType = data.displayType;
        }
        if (typeof data.decimalPlaces === 'number' && data.decimalPlaces >= 0 && data.decimalPlaces <= 15) {
            this.decimalPlaces = data.decimalPlaces;
        }
        if ([8, 16, 32, 64].includes(data.wordSize)) {
            this.wordSize = data.wordSize;
        }
        if (typeof data.isSignedInt === 'boolean') {
            this.isSignedInt = data.isSignedInt;
        }
        if (data.stackMode === 'UNLIMITED' || data.stackMode === 'XYZT') {
            this.stackMode = data.stackMode;
        }
        if (typeof data.stackLiftDisabled === 'boolean') {
            this.stackLiftDisabled = data.stackLiftDisabled;
        }
        if (this.stackMode === 'XYZT') {
            this.ensureXYZT();
        }
        if (data.registers && typeof data.registers === 'object') {
            this.registers = this.deserializeRegisters(data.registers, true);
        }
        if (Array.isArray(data.history)) {
            this.history = data.history.slice(0, 25)
                .filter(h => h && typeof h === 'object')
                .map(h => ({ ...h, rawResult: this.deserializeVal(h.rawResult) }));
        }
        return true;
    }

    isCommand(cmd) {
        if (!cmd || typeof cmd !== 'string') return false;
        const normalized = cmd.trim().toUpperCase();
        return this.commandAliases.hasOwnProperty(normalized);
    }

    cleanFloat(val) {
        if (typeof val !== 'number' || isNaN(val) || !isFinite(val)) return val;
        if (Object.is(val, -0) || val === 0) return 0;
        if (Number.isSafeInteger(val)) return val;
        return parseFloat(val.toPrecision(15));
    }

    /**
     * Exact quadrant-aware trigonometry for DEG, GRAD, and RAD
     */
    computeTrig(fn, angle) {
        if (this.angleUnit === 'DEG') {
            const mod = ((angle % 360) + 360) % 360;
            if (fn === 'sin') {
                if (mod === 0 || mod === 180) return { value: 0 };
                if (mod === 90) return { value: 1 };
                if (mod === 270) return { value: -1 };
            } else if (fn === 'cos') {
                if (mod === 90 || mod === 270) return { value: 0 };
                if (mod === 0) return { value: 1 };
                if (mod === 180) return { value: -1 };
            } else if (fn === 'tan') {
                if (mod === 90 || mod === 270) return { error: 'Tangent undefined at ±90°' };
                if (mod === 0 || mod === 180) return { value: 0 };
                if (mod === 45 || mod === 225) return { value: 1 };
                if (mod === 135 || mod === 315) return { value: -1 };
            }
        } else if (this.angleUnit === 'GRAD') {
            const mod = ((angle % 400) + 400) % 400;
            if (fn === 'sin') {
                if (mod === 0 || mod === 200) return { value: 0 };
                if (mod === 100) return { value: 1 };
                if (mod === 300) return { value: -1 };
            } else if (fn === 'cos') {
                if (mod === 100 || mod === 300) return { value: 0 };
                if (mod === 0) return { value: 1 };
                if (mod === 200) return { value: -1 };
            } else if (fn === 'tan') {
                if (mod === 100 || mod === 300) return { error: 'Tangent undefined at ±100 grad' };
                if (mod === 0 || mod === 200) return { value: 0 };
                if (mod === 50 || mod === 250) return { value: 1 };
                if (mod === 150 || mod === 350) return { value: -1 };
            }
        } else {
            const piMultiple = angle / Math.PI;
            const halfPiMultiple = Math.round(angle / (Math.PI / 2));
            if (fn === 'sin' && Math.abs(piMultiple - Math.round(piMultiple)) < 1e-14) {
                return { value: 0 };
            }
            if (fn === 'cos' && Math.abs(halfPiMultiple) % 2 === 1 && Math.abs(angle - halfPiMultiple * (Math.PI / 2)) < 1e-14) {
                return { value: 0 };
            }
            if (fn === 'tan') {
                if (Math.abs(halfPiMultiple) % 2 === 1 && Math.abs(angle - halfPiMultiple * (Math.PI / 2)) < 1e-14) {
                    return { error: 'Tangent undefined at odd π/2' };
                }
                if (Math.abs(piMultiple - Math.round(piMultiple)) < 1e-14) {
                    return { value: 0 };
                }
            }
        }
        const rad = this.toRadians(angle);
        return { value: this.cleanFloat(Math[fn](rad)) };
    }

    /**
     * Mask a BigInt bitwise result according to wordSize (8/16/32/64) and isSignedInt
     * Preserves full 64-bit values as exact BigInt without 53-bit truncation errors.
     */
    maskBitwiseResult(bigVal) {
        const masked = this.isSignedInt
            ? BigInt.asIntN(this.wordSize, bigVal)
            : BigInt.asUintN(this.wordSize, bigVal);
        return { value: this.normalizeStackValue(masked) };
    }

    toWordBigInt(val) {
        if (typeof val === 'bigint') {
            return this.isSignedInt
                ? BigInt.asIntN(this.wordSize, val)
                : BigInt.asUintN(this.wordSize, val);
        }
        const truncated = Math.trunc(val);
        if (!Number.isFinite(truncated)) return 0n;
        const b = BigInt(truncated);
        return this.isSignedInt
            ? BigInt.asIntN(this.wordSize, b)
            : BigInt.asUintN(this.wordSize, b);
    }

    toRadians(angle) {
        if (this.angleUnit === 'DEG') {
            return (angle / 180.0) * Math.PI;
        } else if (this.angleUnit === 'GRAD') {
            return (angle / 200.0) * Math.PI;
        }
        return angle;
    }

    fromRadians(rad) {
        if (this.angleUnit === 'DEG') {
            return (rad / Math.PI) * 180.0;
        } else if (this.angleUnit === 'GRAD') {
            return (rad / Math.PI) * 200.0;
        }
        return rad;
    }

    getRadix() {
        switch (this.numberBase) {
            case 'HEX': return 16;
            case 'OCT': return 8;
            case 'BIN': return 2;
            case 'DEC':
            default: return 10;
        }
    }

    groupBaseDigits(intStr) {
        return intStr.replace(/\B(?=(.{4})+(?!.))/g, ' ');
    }

    /**
     * Find an exact small rational approximation p/q (q <= maxDenom) via continued fractions
     */
    toSmallRational(val, maxDenom = 99999, tol = 1e-11) {
        if (typeof val !== 'number' || !isFinite(val)) return null;
        const sign = val < 0 ? -1 : 1;
        let x = Math.abs(val);
        if (x === 0) return { p: 0, q: 1 };
        let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
        let b = x;
        for (let i = 0; i < 64; i++) {
            const a = Math.floor(b);
            const h = a * h1 + h2;
            const k = a * k1 + k2;
            if (k > maxDenom) break;
            h2 = h1; h1 = h;
            k2 = k1; k1 = k;
            if (Math.abs(x - h1 / k1) <= tol * Math.max(1, x)) {
                return { p: sign * h1, q: k1 };
            }
            const rem = b - a;
            if (rem < 1e-15) break;
            b = 1 / rem;
        }
        if (k1 > 0 && k1 <= maxDenom && Math.abs(x - h1 / k1) <= tol * Math.max(1, x)) {
            return { p: sign * h1, q: k1 };
        }
        return null;
    }

    /**
     * Format a finite number as best rational fraction approximation (maxDenom = 99999)
     */
    formatFraction(val, maxDenom = 99999) {
        if (typeof val !== 'number' || !isFinite(val)) return null;
        const sign = val < 0 ? -1 : 1;
        let x = Math.abs(val);
        if (x === 0) {
            return { p: 0, q: 1, exact: true, improper: '0', mixed: '0' };
        }
        let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
        let b = x;
        for (let i = 0; i < 64; i++) {
            const a = Math.floor(b);
            const h = a * h1 + h2;
            const k = a * k1 + k2;
            if (k > maxDenom) break;
            h2 = h1; h1 = h;
            k2 = k1; k1 = k;
            if (Math.abs(x - h1 / k1) <= 1e-12 * Math.max(1, x)) break;
            const rem = b - a;
            if (rem < 1e-15) break;
            b = 1 / rem;
        }
        const p = sign * h1;
        const q = k1 || 1;
        const exact = Math.abs(val - p / q) <= 1e-11 * Math.max(1, Math.abs(val));
        const improper = q === 1 ? String(p) : `${p}/${q}`;
        let mixed = improper;
        if (q > 1 && Math.abs(p) > q) {
            const whole = Math.trunc(p / q);
            const rem = Math.abs(p % q);
            mixed = rem === 0 ? String(whole) : `${whole} ${rem}/${q}`;
        }
        return { p, q, exact, improper, mixed };
    }

    /**
     * Format decimal degrees as human-readable D° MM′ SS.ss″
     */
    formatDMS(val) {
        if (typeof val !== 'number' || !isFinite(val)) return String(val);
        const sign = val < 0 ? '-' : '';
        const absVal = Math.abs(val);
        let deg = Math.floor(absVal);
        const minFloat = (absVal - deg) * 60;
        let min = Math.floor(minFloat);
        let sec = (minFloat - min) * 60;
        if (sec >= 59.995) {
            sec = 0;
            min += 1;
        }
        if (min >= 60) {
            min = 0;
            deg += 1;
        }
        const secStr = sec.toFixed(2).padStart(5, '0');
        return `${sign}${deg}° ${String(min).padStart(2, '0')}′ ${secStr}″`;
    }

    gcdInt(a, b) {
        let x = Math.abs(Math.trunc(a));
        let y = Math.abs(Math.trunc(b));
        while (y !== 0) {
            const t = x % y;
            x = y;
            y = t;
        }
        return x;
    }

    formatNumber(num) {
        const radix = this.getRadix();

        if (typeof num === 'bigint') {
            if (radix !== 10) {
                const shouldGroup = radix === 2 || this.displayType === 'Grouped';
                if (this.isSignedInt && num < 0n) {
                    const rawStr = BigInt.asUintN(this.wordSize, num).toString(radix).toUpperCase();
                    return shouldGroup ? this.groupBaseDigits(rawStr) : rawStr;
                }
                const absB = num < 0n ? -num : num;
                const rawStr = absB.toString(radix).toUpperCase();
                return (num < 0n ? '-' : '') + (shouldGroup ? this.groupBaseDigits(rawStr) : rawStr);
            }
            switch (this.displayType) {
                case 'Fixed': {
                    const dp = Math.max(0, Math.min(15, this.decimalPlaces));
                    return num.toString(10) + (dp > 0 ? '.' + '0'.repeat(dp) : '');
                }
                case 'Grouped': {
                    const s = num.toString(10);
                    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
                }
                case 'Scientific':
                    return Number(num).toExponential(Math.max(0, Math.min(15, this.decimalPlaces))).toUpperCase();
                case 'Engineering': {
                    if (num === 0n) return (0).toFixed(Math.max(0, Math.min(15, this.decimalPlaces))) + 'E+0';
                    const f = Number(num);
                    const exp = Math.floor(Math.log10(Math.abs(f)));
                    const engExp = Math.floor(exp / 3) * 3;
                    const mantissa = f / Math.pow(10, engExp);
                    const dp = Math.max(0, Math.min(15, this.decimalPlaces));
                    const sign = engExp >= 0 ? '+' : '';
                    return `${mantissa.toFixed(dp)}E${sign}${engExp}`;
                }
                case 'Standard':
                default:
                    return num.toString(10);
            }
        }

        if (typeof num !== 'number' || Number.isNaN(num)) return 'NaN';
        if (!Number.isFinite(num)) return num > 0 ? 'Infinity' : '-Infinity';

        if (radix !== 10) {
            const shouldGroup = radix === 2 || this.displayType === 'Grouped';
            if (this.isSignedInt && Number.isInteger(num) && num < 0 && Number.isSafeInteger(num)) {
                const rawStr = BigInt.asUintN(this.wordSize, BigInt(num)).toString(radix).toUpperCase();
                return shouldGroup ? this.groupBaseDigits(rawStr) : rawStr;
            }

            let isNeg = num < 0;
            let absNum = Math.abs(num);
            let intPart = Math.floor(absNum);
            let fracPart = absNum - intPart;

            let intStr = intPart.toString(radix).toUpperCase();
            if (shouldGroup) {
                intStr = this.groupBaseDigits(intStr);
            }
            if (fracPart === 0) {
                return (isNeg ? '-' : '') + intStr;
            }

            let maxFracDigits = radix === 16 ? 10 : (radix === 8 ? 12 : 16);
            let fracStr = '';
            let currentFrac = fracPart;

            for (let i = 0; i < maxFracDigits && currentFrac > 0; i++) {
                currentFrac *= radix;
                let digit = Math.floor(currentFrac);
                fracStr += digit.toString(radix).toUpperCase();
                currentFrac -= digit;
                if (Math.abs(currentFrac) < 1e-12) break;
            }

            return (isNeg ? '-' : '') + intStr + '.' + fracStr;
        }

        switch (this.displayType) {
            case 'Fixed':
                return num.toFixed(Math.max(0, Math.min(15, this.decimalPlaces)));
            case 'Scientific':
                return num.toExponential(Math.max(0, Math.min(15, this.decimalPlaces))).toUpperCase();
            case 'Engineering': {
                const dp = Math.max(0, Math.min(15, this.decimalPlaces));
                if (num === 0) return (0).toFixed(dp) + 'E+0';
                const exp = Math.floor(Math.log10(Math.abs(num)));
                let engExp = Math.floor(exp / 3) * 3;
                let mantissa = num / Math.pow(10, engExp);
                let mStr = mantissa.toFixed(dp);
                if (Math.abs(parseFloat(mStr)) >= 1000) {
                    engExp += 3;
                    mantissa = num / Math.pow(10, engExp);
                    mStr = mantissa.toFixed(dp);
                }
                const sign = engExp >= 0 ? '+' : '';
                return `${mStr}E${sign}${engExp}`;
            }
            case 'Grouped': {
                const rounded = this.cleanFloat(num);
                const parts = rounded.toString().split('.');
                parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
                return parts.join('.');
            }
            case 'Standard':
            default: {
                const rounded = this.cleanFloat(num);
                return rounded.toString();
            }
        }
    }

    parseInput(inputStr) {
        if (!inputStr || typeof inputStr !== 'string') return NaN;
        const str = inputStr.trim().replace(/[\s,_]/g, '');
        if (str === '') return NaN;
        const radix = this.getRadix();

        if (radix === 10) {
            if (/^[-+]?\d+$/.test(str)) {
                const digits = (str[0] === '-' || str[0] === '+') ? str.slice(1) : str;
                if (digits.length >= 16) {
                    try {
                        const b = BigInt(str);
                        if (b >= -(1n << 64n) && b <= (1n << 64n) - 1n) {
                            return this.normalizeStackValue(b);
                        }
                    } catch (e) {}
                }
            }
            if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(str)) {
                return NaN;
            }
            return parseFloat(str);
        }

        const isNeg = str.startsWith('-');
        const cleanStr = (isNeg || str.startsWith('+')) ? str.substring(1) : str;
        if (cleanStr === '') return NaN;

        const pattern = radix === 16
            ? /^[0-9A-Fa-f]+(\.[0-9A-Fa-f]+)?$/
            : radix === 8
                ? /^[0-7]+(\.[0-7]+)?$/
                : /^[01]+(\.[01]+)?$/;
        if (!pattern.test(cleanStr)) {
            return NaN;
        }

        const dotIdx = cleanStr.indexOf('.');
        if (dotIdx < 0) {
            try {
                const prefix = radix === 16 ? '0x' : (radix === 8 ? '0o' : '0b');
                const bigVal = BigInt(prefix + cleanStr);
                return this.normalizeStackValue(isNeg ? -bigVal : bigVal);
            } catch (e) {
                const intVal = parseInt(cleanStr, radix);
                return isNeg ? -intVal : intVal;
            }
        }

        const intPartStr = cleanStr.substring(0, dotIdx);
        const fracPartStr = cleanStr.substring(dotIdx + 1);

        const intVal = intPartStr.length > 0 ? parseInt(intPartStr, radix) : 0;
        let fracVal = 0;

        for (let i = 0; i < fracPartStr.length; i++) {
            const digit = parseInt(fracPartStr[i], radix);
            if (isNaN(digit)) return NaN;
            fracVal += digit / Math.pow(radix, i + 1);
        }

        const total = intVal + fracVal;
        return isNeg ? -total : total;
    }

    executeOperation(rawOp, currentInputVal = null) {
        const normalized = (rawOp || '').trim().toUpperCase();
        const op = this.commandAliases[normalized] || normalized;

        if (op === 'UNDO') {
            return this.undo();
        }
        if (op === 'REDO') {
            return this.redo();
        }
        if (op === 'HYP') {
            this.isHyperbolic = !this.isHyperbolic;
            return { success: true };
        }

        // Snapshot state before any stack modification
        this.saveSnapshot();
        let snapshotsSaved = 1;

        if (currentInputVal !== null && !Number.isNaN(currentInputVal)) {
            if (typeof currentInputVal === 'number' && !Number.isFinite(currentInputVal)) {
                this.undoStack.pop();
                return { success: false, error: 'Numeric overflow' };
            }
            this.pushOperand(this.normalizeStackValue(currentInputVal));
            if (op !== 'ENTER') {
                this.saveSnapshot();
                snapshotsSaved = 2;
            }
        }

        const isExactInt = (v) => typeof v === 'bigint' || (typeof v === 'number' && Number.isSafeInteger(v));
        const maxBig128 = (1n << 128n) - 1n;
        const clampBigResult = (b) => {
            const absB = b < 0n ? -b : b;
            if (absB > maxBig128) return this.cleanFloat(Number(b));
            return this.normalizeStackValue(b);
        };

        let result = null;
        let operands = [];
        let logName = rawOp;
        let extraMeta = {};

        // Capture Last X before performing modifying mathematical operation
        const prevLastX = this.stack.lastX;
        const skipLastXOps = [
            'LASTX', 'DUP', 'SWAP', 'ROLL_UP', 'ROLL_DOWN', 'CLR', 'CLA', 'HYP',
            'UNDO', 'REDO', 'ENTER', 'DROP', 'TO_FRAC',
            'PI', 'E', 'RAND',
            'M_STORE', 'M_RECALL', 'M_ADD', 'M_SUB', 'M_CLEAR'
        ];
        if (
            !skipLastXOps.includes(op) &&
            !op.startsWith('CONST_') &&
            !op.startsWith('STO') &&
            !op.startsWith('RCL') &&
            !op.startsWith('CLR_R')
        ) {
            if (this.stackMode === 'XYZT') {
                this.ensureXYZT();
                this.stack.lastX = this.stack.peek();
            } else if (this.stack.count > 0) {
                this.stack.lastX = this.stack.peek();
            }
        }

        const abortAndRestore = (errorMsg) => {
            this.stack.lastX = prevLastX;
            let snap = null;
            for (let i = 0; i < snapshotsSaved; i++) {
                if (this.undoStack.length > 0) {
                    snap = this.undoStack.pop();
                }
            }
            if (snap) {
                this.stack.items = [...snap.items];
                this.stack.lastX = snap.lastX;
                if (snap.registers && typeof snap.registers === 'object') {
                    this.registers = { ...snap.registers };
                }
                if (snap.stackMode === 'UNLIMITED' || snap.stackMode === 'XYZT') {
                    this.stackMode = snap.stackMode;
                }
                this.stackLiftDisabled = Boolean(snap.stackLiftDisabled);
                if ('angleUnit' in snap) {
                    this.angleUnit = snap.angleUnit;
                }
            }
            return { success: false, error: errorMsg };
        };

        try {
            switch (op) {
                // Arithmetic
                case 'ADD': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    const a = this.popOperand();
                    operands = [a, b];
                    if ((typeof a === 'bigint' || typeof b === 'bigint') && isExactInt(a) && isExactInt(b)) {
                        result = clampBigResult(BigInt(a) + BigInt(b));
                    } else {
                        result = this.cleanFloat(this.toFloat(a) + this.toFloat(b));
                    }
                    logName = '+';
                    break;
                }
                case 'SUB': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    const a = this.popOperand();
                    operands = [a, b];
                    if ((typeof a === 'bigint' || typeof b === 'bigint') && isExactInt(a) && isExactInt(b)) {
                        result = clampBigResult(BigInt(a) - BigInt(b));
                    } else {
                        result = this.cleanFloat(this.toFloat(a) - this.toFloat(b));
                    }
                    logName = '-';
                    break;
                }
                case 'MULT': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    const a = this.popOperand();
                    operands = [a, b];
                    if ((typeof a === 'bigint' || typeof b === 'bigint') && isExactInt(a) && isExactInt(b)) {
                        result = clampBigResult(BigInt(a) * BigInt(b));
                    } else {
                        result = this.cleanFloat(this.toFloat(a) * this.toFloat(b));
                    }
                    logName = '×';
                    break;
                }
                case 'DIV': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    if (b === 0 || b === 0n) {
                        return abortAndRestore('Division by zero');
                    }
                    const a = this.popOperand();
                    operands = [a, b];
                    if ((typeof a === 'bigint' || typeof b === 'bigint') && isExactInt(a) && isExactInt(b)) {
                        const ba = BigInt(a);
                        const bb = BigInt(b);
                        result = (ba % bb === 0n) ? clampBigResult(ba / bb) : this.cleanFloat(Number(ba) / Number(bb));
                    } else {
                        result = this.cleanFloat(this.toFloat(a) / this.toFloat(b));
                    }
                    logName = '÷';
                    break;
                }
                case 'MOD': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    if (b === 0 || b === 0n) {
                        return abortAndRestore('Modulo by zero');
                    }
                    const a = this.popOperand();
                    operands = [a, b];
                    if ((typeof a === 'bigint' || typeof b === 'bigint') && isExactInt(a) && isExactInt(b)) {
                        const ab = BigInt(a), bb = BigInt(b);
                        let rem = ab % bb;
                        if (rem !== 0n && (rem < 0n) !== (bb < 0n)) rem += bb;
                        result = clampBigResult(rem);
                    } else {
                        const af = this.toFloat(a), bf = this.toFloat(b);
                        let rem = af % bf;
                        if (rem !== 0 && (rem < 0) !== (bf < 0)) rem += bf;
                        result = this.cleanFloat(rem);
                    }
                    logName = 'mod';
                    break;
                }
                case 'RMD': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    if (b === 0) {
                        return abortAndRestore('Modulo by zero');
                    }
                    const a = this.popOperand();
                    operands = [a, b];
                    // Truncated remainder (C/JS convention: sign matches dividend)
                    result = this.cleanFloat(a % b);
                    logName = 'rmd';
                    break;
                }
                case 'NEG': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const a = this.popOperand();
                    operands = [a];
                    result = typeof a === 'bigint' ? this.normalizeStackValue(-a) : this.cleanFloat(-a);
                    logName = 'Neg';
                    break;
                }
                case 'ABS': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const a = this.popOperand();
                    operands = [a];
                    result = typeof a === 'bigint' ? this.normalizeStackValue(a < 0n ? -a : a) : this.cleanFloat(Math.abs(a));
                    logName = '|x|';
                    break;
                }
                case 'INV': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    if (a === 0) {
                        return abortAndRestore('Division by zero');
                    }
                    operands = [aRaw];
                    result = this.cleanFloat(1.0 / a);
                    logName = '1/x';
                    break;
                }
                case 'SQRT': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    if (a < 0) {
                        return abortAndRestore('Cannot calculate square root of negative number');
                    }
                    operands = [aRaw];
                    result = this.cleanFloat(Math.sqrt(a));
                    logName = '√';
                    break;
                }
                case 'CBRT': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    operands = [aRaw];
                    result = this.cleanFloat(Math.cbrt(this.toFloat(aRaw)));
                    logName = '³√';
                    break;
                }
                case 'SQ': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    operands = [aRaw];
                    result = typeof aRaw === 'bigint' ? clampBigResult(aRaw * aRaw) : this.cleanFloat(aRaw * aRaw);
                    logName = 'x²';
                    break;
                }
                case 'CUBE': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    result = this.cleanFloat(a * a * a);
                    logName = 'x³';
                    break;
                }
                case 'POW': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xRaw = this.popOperand();
                    const yRaw = this.popOperand();
                    const x = this.toFloat(xRaw);
                    const y = this.toFloat(yRaw);
                    operands = [yRaw, xRaw];
                    if (y === 0 && x < 0) {
                        return abortAndRestore('Division by zero');
                    }
                    if (y < 0 && !Number.isInteger(x)) {
                        const rat = this.toSmallRational(x, 99999, 1e-11);
                        if (!rat || rat.q % 2 === 0) {
                            return abortAndRestore('Negative base requires integer or odd-root rational exponent');
                        }
                        const sign = Math.abs(rat.p) % 2 === 1 ? -1 : 1;
                        result = this.cleanFloat(sign * Math.pow(Math.abs(y), rat.p / rat.q));
                    } else {
                        result = this.cleanFloat(Math.pow(y, x));
                    }
                    logName = 'yˣ';
                    break;
                }
                case 'XROOT': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xRaw = this.popOperand();
                    const yRaw = this.popOperand();
                    const x = this.toFloat(xRaw);
                    const y = this.toFloat(yRaw);
                    if (x === 0) {
                        return abortAndRestore('Root degree cannot be zero');
                    }
                    if (y === 0 && x < 0) {
                        return abortAndRestore('Division by zero');
                    }
                    operands = [yRaw, xRaw];
                    if (y < 0) {
                        const rat = this.toSmallRational(1 / x, 99999, 1e-11);
                        if (!rat || rat.q % 2 === 0) {
                            return abortAndRestore('Cannot calculate even or irrational root of negative number');
                        }
                        const sign = Math.abs(rat.p) % 2 === 1 ? -1 : 1;
                        result = this.cleanFloat(sign * Math.pow(Math.abs(y), rat.p / rat.q));
                    } else {
                        result = this.cleanFloat(Math.pow(y, 1.0 / x));
                    }
                    logName = 'ˣ√y';
                    break;
                }
                case 'POW10': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    operands = [aRaw];
                    result = this.cleanFloat(Math.pow(10, this.toFloat(aRaw)));
                    logName = '10ˣ';
                    break;
                }
                case 'POW2': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    operands = [aRaw];
                    result = this.cleanFloat(Math.pow(2, this.toFloat(aRaw)));
                    logName = '2ˣ';
                    break;
                }
                case 'POWE': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    operands = [aRaw];
                    result = this.cleanFloat(Math.exp(this.toFloat(aRaw)));
                    logName = 'eˣ';
                    break;
                }
                case 'LOG10': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    if (a <= 0) {
                        return abortAndRestore('Log domain error (x <= 0)');
                    }
                    operands = [aRaw];
                    result = this.cleanFloat(Math.log10(a));
                    logName = 'log';
                    break;
                }
                case 'LOG2': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    if (a <= 0) {
                        return abortAndRestore('Log domain error (x <= 0)');
                    }
                    operands = [aRaw];
                    result = this.cleanFloat(Math.log2(a));
                    logName = 'log₂';
                    break;
                }
                case 'LN': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    if (a <= 0) {
                        return abortAndRestore('Natural log domain error (x <= 0)');
                    }
                    operands = [aRaw];
                    result = this.cleanFloat(Math.log(a));
                    logName = 'ln';
                    break;
                }
                case 'FACT': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    if (a < 0 || !Number.isInteger(a) || a > 170) {
                        return abortAndRestore('Factorial requires integer (0 to 170)');
                    }
                    operands = [aRaw];
                    let f = 1;
                    for (let i = 2; i <= a; i++) f *= i;
                    result = f;
                    logName = 'x!';
                    break;
                }
                case 'NCR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const rRaw = this.popOperand();
                    const nRaw = this.popOperand();
                    const r = this.toFloat(rRaw);
                    const n = this.toFloat(nRaw);
                    if (n < 0 || r < 0 || !Number.isInteger(n) || !Number.isInteger(r) || r > n) {
                        return abortAndRestore('nCr requires integers with 0 <= r <= n');
                    }
                    const k = Math.min(r, n - r);
                    let comb = 1;
                    for (let i = 1; i <= k; i++) {
                        comb = (comb * (n - k + i)) / i;
                    }
                    if (!Number.isFinite(comb)) {
                        return abortAndRestore('Combination overflow');
                    }
                    operands = [nRaw, rRaw];
                    result = comb <= Number.MAX_SAFE_INTEGER ? Math.round(comb) : this.cleanFloat(comb);
                    logName = 'nCr';
                    break;
                }
                case 'NPR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const rRaw = this.popOperand();
                    const nRaw = this.popOperand();
                    const r = this.toFloat(rRaw);
                    const n = this.toFloat(nRaw);
                    if (n < 0 || r < 0 || !Number.isInteger(n) || !Number.isInteger(r) || r > n) {
                        return abortAndRestore('nPr requires integers with 0 <= r <= n');
                    }
                    let perm = 1;
                    for (let i = 0; i < r; i++) {
                        perm *= (n - i);
                    }
                    if (!Number.isFinite(perm)) {
                        return abortAndRestore('Permutation overflow');
                    }
                    operands = [nRaw, rRaw];
                    result = perm <= Number.MAX_SAFE_INTEGER ? Math.round(perm) : this.cleanFloat(perm);
                    logName = 'nPr';
                    break;
                }
                case 'GCD': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    const a = this.popOperand();
                    if (!Number.isInteger(a) || !Number.isInteger(b)) {
                        return abortAndRestore('GCD requires integer operands');
                    }
                    operands = [a, b];
                    result = this.gcdInt(a, b);
                    logName = 'GCD';
                    break;
                }
                case 'LCM': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const b = this.popOperand();
                    const a = this.popOperand();
                    if (!Number.isInteger(a) || !Number.isInteger(b)) {
                        return abortAndRestore('LCM requires integer operands');
                    }
                    operands = [a, b];
                    if (a === 0 || b === 0) {
                        result = 0;
                    } else {
                        result = this.cleanFloat(Math.abs(a / this.gcdInt(a, b)) * Math.abs(b));
                    }
                    logName = 'LCM';
                    break;
                }

                // Trigonometry & Hyperbolic
                case 'SIN':
                case 'SINH': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    if (this.isHyperbolic || op === 'SINH') {
                        result = this.cleanFloat(Math.sinh(a));
                        logName = 'sinh';
                    } else {
                        const trig = this.computeTrig('sin', a);
                        if (trig.error) return abortAndRestore(trig.error);
                        result = trig.value;
                        logName = 'sin';
                    }
                    break;
                }
                case 'COS':
                case 'COSH': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    if (this.isHyperbolic || op === 'COSH') {
                        result = this.cleanFloat(Math.cosh(a));
                        logName = 'cosh';
                    } else {
                        const trig = this.computeTrig('cos', a);
                        if (trig.error) return abortAndRestore(trig.error);
                        result = trig.value;
                        logName = 'cos';
                    }
                    break;
                }
                case 'TAN':
                case 'TANH': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    if (this.isHyperbolic || op === 'TANH') {
                        result = this.cleanFloat(Math.tanh(a));
                        logName = 'tanh';
                    } else {
                        const trig = this.computeTrig('tan', a);
                        if (trig.error) return abortAndRestore(trig.error);
                        result = trig.value;
                        logName = 'tan';
                    }
                    break;
                }
                case 'ASIN':
                case 'ASINH': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    if (this.isHyperbolic || op === 'ASINH') {
                        result = this.cleanFloat(Math.asinh(a));
                        logName = 'asinh';
                    } else {
                        if (a < -1 || a > 1) {
                            return abortAndRestore('asin domain error (-1 to 1)');
                        }
                        result = this.cleanFloat(this.fromRadians(Math.asin(a)));
                        logName = 'asin';
                    }
                    break;
                }
                case 'ACOS':
                case 'ACOSH': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    if (this.isHyperbolic || op === 'ACOSH') {
                        if (a < 1) {
                            return abortAndRestore('acosh domain error (x >= 1)');
                        }
                        result = this.cleanFloat(Math.acosh(a));
                        logName = 'acosh';
                    } else {
                        if (a < -1 || a > 1) {
                            return abortAndRestore('acos domain error (-1 to 1)');
                        }
                        result = this.cleanFloat(this.fromRadians(Math.acos(a)));
                        logName = 'acos';
                    }
                    break;
                }
                case 'ATAN':
                case 'ATANH': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const aRaw = this.popOperand();
                    const a = this.toFloat(aRaw);
                    operands = [aRaw];
                    if (this.isHyperbolic || op === 'ATANH') {
                        if (a <= -1 || a >= 1) {
                            return abortAndRestore('atanh domain error (-1 < x < 1)');
                        }
                        result = this.cleanFloat(Math.atanh(a));
                        logName = 'atanh';
                    } else {
                        result = this.cleanFloat(this.fromRadians(Math.atan(a)));
                        logName = 'atan';
                    }
                    break;
                }
                case 'DRG_CONV': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const a = this.popOperand();
                    operands = [a];
                    const prevAngleUnit = this.angleUnit;
                    if (this.undoStack.length > 0) {
                        this.undoStack[this.undoStack.length - 1].angleUnit = prevAngleUnit;
                    }
                    if (prevAngleUnit === 'DEG') {
                        this.angleUnit = 'RAD';
                        result = this.cleanFloat((a * Math.PI) / 180);
                    } else if (prevAngleUnit === 'RAD') {
                        this.angleUnit = 'GRAD';
                        result = this.cleanFloat((a * 200) / Math.PI);
                    } else {
                        this.angleUnit = 'DEG';
                        result = this.cleanFloat((a * 180) / 200);
                    }
                    extraMeta = { prevAngleUnit, angleUnit: this.angleUnit };
                    logName = `${prevAngleUnit}→${this.angleUnit}`;
                    break;
                }
                case 'TO_FRAC': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const x = this.stack.peek();
                    const frac = this.formatFraction(x, 99999);
                    if (!frac) return abortAndRestore('Cannot approximate as fraction');
                    if (snapshotsSaved === 1 && this.undoStack.length > 0) {
                        this.undoStack.pop();
                    }
                    return { success: true, result: x, fraction: frac };
                }
                case 'TO_DMS': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const a = this.popOperand();
                    operands = [a];
                    const sign = a < 0 ? -1 : 1;
                    const absVal = Math.abs(a);
                    let deg = Math.floor(absVal);
                    const minFloat = (absVal - deg) * 60;
                    let min = Math.floor(minFloat);
                    let sec = (minFloat - min) * 60;
                    sec = Math.round(sec * 10000) / 10000;
                    if (sec >= 60) { sec -= 60; min += 1; }
                    if (min >= 60) { min -= 60; deg += 1; }
                    result = this.cleanFloat(sign * (deg + min / 100 + sec / 10000));
                    extraMeta = { formattedDMS: this.formatDMS(a) };
                    logName = '→DMS';
                    break;
                }
                case 'FROM_DMS': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const a = this.popOperand();
                    operands = [a];
                    const sign = a < 0 ? -1 : 1;
                    const absVal = Math.abs(a);
                    const deg = Math.floor(absVal);
                    const frac = (absVal - deg) * 100;
                    // Guard against floating noise like 29.999999999999996
                    const minRaw = frac + 1e-10;
                    const min = Math.floor(minRaw);
                    const sec = (frac - min) * 100;
                    const secClean = Math.max(0, sec);
                    if (min >= 60 || secClean >= 60 - 1e-9) {
                        return abortAndRestore('Invalid D.MMSS value (minutes/seconds >= 60)');
                    }
                    result = this.cleanFloat(sign * (deg + min / 60 + secClean / 3600));
                    extraMeta = { formattedDMS: this.formatDMS(result) };
                    logName = 'DMS→';
                    break;
                }

                // Mathematical & Physical Constants
                case 'PI': {
                    result = Math.PI;
                    logName = 'π';
                    break;
                }
                case 'E': {
                    result = Math.E;
                    logName = 'e';
                    break;
                }
                case 'CONST_PHI': {
                    result = 1.618033988749895;
                    logName = 'φ';
                    break;
                }
                case 'CONST_C': {
                    result = 299792458;
                    logName = 'c (m/s)';
                    break;
                }
                case 'CONST_G': {
                    result = 9.80665;
                    logName = 'g (m/s²)';
                    break;
                }
                case 'CONST_BIG_G': {
                    result = 6.67430e-11;
                    logName = 'G';
                    break;
                }
                case 'CONST_H': {
                    result = 6.62607015e-34;
                    logName = 'h';
                    break;
                }
                case 'CONST_KB': {
                    result = 1.380649e-23;
                    logName = 'k_B';
                    break;
                }
                case 'CONST_NA': {
                    result = 6.02214076e23;
                    logName = 'N_A';
                    break;
                }
                case 'CONST_QE': {
                    result = 1.602176634e-19;
                    logName = 'q_e';
                    break;
                }
                case 'CONST_ME': {
                    result = 9.1093837015e-31;
                    logName = 'm_e';
                    break;
                }
                case 'CONST_EPS0': {
                    result = 8.8541878128e-12;
                    logName = 'ε₀';
                    break;
                }
                case 'CONST_R': {
                    result = 8.314462618;
                    logName = 'R';
                    break;
                }
                case 'RAND': {
                    result = Math.random();
                    logName = 'Rand';
                    break;
                }

                // Aggregate Stack Functions
                case 'SUM': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    operands = [...this.stack.items];
                    const total = this.stack.items.reduce((acc, v) => acc + this.toFloat(v), 0);
                    if (this.stackMode === 'XYZT') {
                        this.stack.items = [0, 0, 0, 0];
                        this.stackLiftDisabled = true;
                    } else {
                        this.stack.clear();
                    }
                    result = this.cleanFloat(total);
                    logName = 'Σ Sum';
                    break;
                }
                case 'MEAN': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    operands = [...this.stack.items];
                    const avg = this.stack.items.reduce((acc, v) => acc + this.toFloat(v), 0) / this.stack.count;
                    if (this.stackMode === 'XYZT') {
                        this.stack.items = [0, 0, 0, 0];
                        this.stackLiftDisabled = true;
                    } else {
                        this.stack.clear();
                    }
                    result = this.cleanFloat(avg);
                    logName = 'x̄ Mean';
                    break;
                }
                case 'STD_S': {
                    if (!this.hasArgs(2)) return abortAndRestore('Need at least 2 values for sample std dev');
                    operands = [...this.stack.items];
                    const n = operands.length;
                    const mean = operands.reduce((acc, v) => acc + v, 0) / n;
                    const variance = operands.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1);
                    if (this.stackMode === 'XYZT') {
                        this.stack.items = [0, 0, 0, 0];
                        this.stackLiftDisabled = true;
                    } else {
                        this.stack.clear();
                    }
                    result = this.cleanFloat(Math.sqrt(variance));
                    logName = 's (Sample σ)';
                    break;
                }
                case 'STD_P': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    operands = [...this.stack.items];
                    const n = operands.length;
                    const mean = operands.reduce((acc, v) => acc + v, 0) / n;
                    const variance = operands.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
                    if (this.stackMode === 'XYZT') {
                        this.stack.items = [0, 0, 0, 0];
                        this.stackLiftDisabled = true;
                    } else {
                        this.stack.clear();
                    }
                    result = this.cleanFloat(Math.sqrt(variance));
                    logName = 'σ (Pop σ)';
                    break;
                }

                // Stack Manipulations
                case 'ENTER': {
                    if (this.stackMode === 'XYZT') {
                        this.ensureXYZT();
                        this.stack.items.shift();
                        this.stack.items.push(this.stack.peek());
                        this.stackLiftDisabled = true;
                        this.logOperation('ENTER', [], this.stack.peek());
                        return { success: true };
                    }
                    if (this.stack.count === 0) return abortAndRestore('Stack is empty');
                    this.stack.dup();
                    this.logOperation('ENTER', [], this.stack.peek());
                    return { success: true };
                }
                case 'LASTX': {
                    if (this.stack.lastX === null || !RPNStack.isValidVal(this.stack.lastX)) {
                        return abortAndRestore('No Last X value available');
                    }
                    result = this.stack.lastX;
                    logName = 'Last x';
                    break;
                }
                case 'SWAP': {
                    if (!this.hasArgs(2)) return abortAndRestore('Need at least 2 values to swap');
                    this.stack.swap();
                    this.stackLiftDisabled = false;
                    this.logOperation('SWAP', [], null);
                    return { success: true };
                }
                case 'DROP': {
                    if (this.stackMode === 'XYZT') {
                        this.popOperand();
                        this.logOperation('DROP', [], null);
                        return { success: true };
                    }
                    if (this.stack.count === 0) return abortAndRestore('Stack is empty');
                    this.stack.drop();
                    this.logOperation('DROP', [], null);
                    return { success: true };
                }
                case 'DUP': {
                    if (this.stackMode === 'XYZT') {
                        this.ensureXYZT();
                        this.stack.items.shift();
                        this.stack.items.push(this.stack.peek());
                        this.stackLiftDisabled = false;
                        this.logOperation('DUP', [], this.stack.peek());
                        return { success: true };
                    }
                    if (this.stack.count === 0) return abortAndRestore('Stack is empty');
                    this.stack.dup();
                    this.logOperation('DUP', [], this.stack.peek());
                    return { success: true };
                }
                case 'ROLL_UP': {
                    if (!this.hasArgs(2)) return abortAndRestore('Need at least 2 values to roll');
                    this.stack.rotateUp();
                    this.stackLiftDisabled = false;
                    this.logOperation('ROLL_UP', [], null);
                    return { success: true };
                }
                case 'ROLL_DOWN': {
                    if (!this.hasArgs(2)) return abortAndRestore('Need at least 2 values to roll');
                    this.stack.rotateDown();
                    this.stackLiftDisabled = false;
                    this.logOperation('ROLL_DOWN', [], null);
                    return { success: true };
                }
                case 'CLR': {
                    if (this.stackMode === 'XYZT') {
                        this.ensureXYZT();
                        this.stack.items[3] = 0;
                        this.stackLiftDisabled = true;
                        return { success: true };
                    }
                    if (this.stack.count === 0) return abortAndRestore('Stack is empty');
                    this.stack.drop();
                    return { success: true };
                }
                case 'CLA': {
                    if (this.stackMode === 'XYZT') {
                        this.stack.items = [0, 0, 0, 0];
                        this.stackLiftDisabled = true;
                        this.logOperation('CLEAR_ALL', [], null);
                        return { success: true };
                    }
                    if (this.stack.count === 0) {
                        this.undoStack.pop();
                        return { success: true };
                    }
                    this.stack.clear();
                    this.logOperation('CLEAR_ALL', [], null);
                    return { success: true };
                }

                case 'AND': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xNum = this.popOperand();
                    const yNum = this.popOperand();
                    const masked = this.maskBitwiseResult(this.toWordBigInt(yNum) & this.toWordBigInt(xNum));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'AND'; operands = [yNum, xNum];
                    break;
                }
                case 'OR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xNum = this.popOperand();
                    const yNum = this.popOperand();
                    const masked = this.maskBitwiseResult(this.toWordBigInt(yNum) | this.toWordBigInt(xNum));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'OR'; operands = [yNum, xNum];
                    break;
                }
                case 'XOR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xNum = this.popOperand();
                    const yNum = this.popOperand();
                    const masked = this.maskBitwiseResult(this.toWordBigInt(yNum) ^ this.toWordBigInt(xNum));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'XOR'; operands = [yNum, xNum];
                    break;
                }
                case 'NAND': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xNum = this.popOperand();
                    const yNum = this.popOperand();
                    const masked = this.maskBitwiseResult(~(this.toWordBigInt(yNum) & this.toWordBigInt(xNum)));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'NAND'; operands = [yNum, xNum];
                    break;
                }
                case 'NOR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xNum = this.popOperand();
                    const yNum = this.popOperand();
                    const masked = this.maskBitwiseResult(~(this.toWordBigInt(yNum) | this.toWordBigInt(xNum)));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'NOR'; operands = [yNum, xNum];
                    break;
                }
                case 'XNOR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xNum = this.popOperand();
                    const yNum = this.popOperand();
                    const masked = this.maskBitwiseResult(~(this.toWordBigInt(yNum) ^ this.toWordBigInt(xNum)));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'XNOR'; operands = [yNum, xNum];
                    break;
                }
                case 'NOT': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const masked = this.maskBitwiseResult(~this.toWordBigInt(xNum));
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'NOT'; operands = [xNum];
                    break;
                }
                case 'SHL': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const masked = this.maskBitwiseResult(this.toWordBigInt(xNum) << 1n);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'SHL'; operands = [xNum];
                    break;
                }
                case 'SHR': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const xb = this.toWordBigInt(xNum);
                    const masked = this.maskBitwiseResult(xb >> 1n);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'SHR'; operands = [xNum];
                    break;
                }
                case 'LSR': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const xb = BigInt.asUintN(this.wordSize, (typeof xNum === 'bigint' ? xNum : BigInt(Math.trunc(xNum))));
                    const masked = this.maskBitwiseResult(xb >> 1n);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'LSR'; operands = [xNum];
                    break;
                }
                case 'ASR': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const xb = BigInt.asIntN(this.wordSize, (typeof xNum === 'bigint' ? xNum : BigInt(Math.trunc(xNum))));
                    const masked = this.maskBitwiseResult(xb >> 1n);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'ASR'; operands = [xNum];
                    break;
                }
                case 'ROL': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const w = BigInt(this.wordSize);
                    const u = BigInt.asUintN(this.wordSize, (typeof xNum === 'bigint' ? xNum : BigInt(Math.trunc(xNum))));
                    const rot = BigInt.asUintN(this.wordSize, (u << 1n) | (u >> (w - 1n)));
                    const masked = this.maskBitwiseResult(rot);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'ROL'; operands = [xNum];
                    break;
                }
                case 'ROR': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const w = BigInt(this.wordSize);
                    const u = BigInt.asUintN(this.wordSize, (typeof xNum === 'bigint' ? xNum : BigInt(Math.trunc(xNum))));
                    const rot = BigInt.asUintN(this.wordSize, (u >> 1n) | (u << (w - 1n)));
                    const masked = this.maskBitwiseResult(rot);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'ROR'; operands = [xNum];
                    break;
                }
                case 'BSWAP': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const xNum = this.popOperand();
                    const byteCount = this.wordSize / 8;
                    const u = BigInt.asUintN(this.wordSize, (typeof xNum === 'bigint' ? xNum : BigInt(Math.trunc(xNum))));
                    let swapped = 0n;
                    for (let i = 0; i < byteCount; i++) {
                        const byteVal = (u >> BigInt(i * 8)) & 0xFFn;
                        swapped = (swapped << 8n) | byteVal;
                    }
                    const masked = this.maskBitwiseResult(swapped);
                    if (masked.error) return abortAndRestore(masked.error);
                    result = masked.value;
                    logName = 'BSWAP'; operands = [xNum];
                    break;
                }
                case 'PCT': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xRaw = this.popOperand();
                    const yRaw = this.stack.peek();
                    result = this.cleanFloat((this.toFloat(yRaw) * this.toFloat(xRaw)) / 100);
                    logName = '%'; operands = [yRaw, xRaw];
                    break;
                }
                case 'PCT_CHG': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xRaw = this.popOperand();
                    const yRaw = this.stack.peek();
                    const x = this.toFloat(xRaw);
                    const y = this.toFloat(yRaw);
                    if (y === 0) return abortAndRestore('Division by zero');
                    result = this.cleanFloat(((x - y) / y) * 100);
                    logName = 'Δ%'; operands = [yRaw, xRaw];
                    break;
                }
                case 'TO_POLAR': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const xRaw = this.popOperand();
                    const yRaw = this.popOperand();
                    const x = this.toFloat(xRaw);
                    const y = this.toFloat(yRaw);
                    const r = this.cleanFloat(Math.hypot(x, y));
                    const theta = this.cleanFloat(this.fromRadians(Math.atan2(y, x)));
                    if (!isFinite(r) || !isFinite(theta)) {
                        return abortAndRestore('Numeric overflow');
                    }
                    this.pushOperand(theta);
                    result = r;
                    logName = '→P'; operands = [xRaw, yRaw];
                    break;
                }
                case 'TO_RECT': {
                    if (!this.hasArgs(2)) return abortAndRestore('Insufficient arguments on stack');
                    const rRaw = this.popOperand();
                    const thetaRaw = this.popOperand();
                    const r = this.toFloat(rRaw);
                    const theta = this.toFloat(thetaRaw);
                    const cosRes = this.computeTrig('cos', theta);
                    const sinRes = this.computeTrig('sin', theta);
                    if (cosRes.error || sinRes.error) return abortAndRestore(cosRes.error || sinRes.error);
                    const x = this.cleanFloat(r * cosRes.value);
                    const y = this.cleanFloat(r * sinRes.value);
                    if (!isFinite(x) || !isFinite(y)) {
                        return abortAndRestore('Numeric overflow');
                    }
                    this.pushOperand(y);
                    result = x;
                    logName = '→R'; operands = [rRaw, thetaRaw];
                    break;
                }
                case 'M_STORE': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const val = this.stack.peek();
                    this.registers['0'] = val;
                    this.logOperation('MS', [val], null);
                    return { success: true, result: val };
                }
                case 'M_RECALL': {
                    if (!this.isValidStackVal(this.registers['0'])) {
                        return abortAndRestore('Memory is empty');
                    }
                    result = this.registers['0'];
                    logName = 'MR'; operands = [];
                    break;
                }
                case 'M_ADD': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const x = this.stack.peek();
                    const prev = this.isValidStackVal(this.registers['0']) ? this.registers['0'] : 0;
                    const updated = (typeof prev === 'bigint' || typeof x === 'bigint') && isExactInt(prev) && isExactInt(x)
                        ? clampBigResult(BigInt(prev) + BigInt(x))
                        : this.cleanFloat(this.toFloat(prev) + this.toFloat(x));
                    if (typeof updated === 'number' && !Number.isFinite(updated)) return abortAndRestore('Numeric overflow');
                    this.registers['0'] = updated;
                    this.logOperation('M+', [x], updated);
                    return { success: true, result: updated };
                }
                case 'M_SUB': {
                    if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                    const x = this.stack.peek();
                    const prev = this.isValidStackVal(this.registers['0']) ? this.registers['0'] : 0;
                    const updated = (typeof prev === 'bigint' || typeof x === 'bigint') && isExactInt(prev) && isExactInt(x)
                        ? clampBigResult(BigInt(prev) - BigInt(x))
                        : this.cleanFloat(this.toFloat(prev) - this.toFloat(x));
                    if (typeof updated === 'number' && !Number.isFinite(updated)) return abortAndRestore('Numeric overflow');
                    this.registers['0'] = updated;
                    this.logOperation('M-', [x], updated);
                    return { success: true, result: updated };
                }
                case 'M_CLEAR': {
                    if (!this.isValidStackVal(this.registers['0']) && currentInputVal === null) {
                        this.undoStack.pop();
                        return { success: true };
                    }
                    delete this.registers['0'];
                    this.logOperation('MC', [], null);
                    return { success: true };
                }
                default: {
                    if (op.startsWith('CONV_')) {
                        const convId = op.slice(5);
                        const conv = this.unitConversions.find(c => c.id === convId);
                        if (!conv) return abortAndRestore(`Unknown conversion: ${rawOp}`);
                        if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                        const xRaw = this.popOperand();
                        const x = this.toFloat(xRaw);
                        if (conv.domainCheck) {
                            const err = conv.domainCheck(x);
                            if (err) return abortAndRestore(err);
                        }
                        const converted = conv.fn(x);
                        if (!Number.isFinite(converted)) return abortAndRestore('Conversion overflow');
                        result = this.cleanFloat(converted);
                        logName = `${conv.from}→${conv.to}`;
                        operands = [xRaw];
                        break;
                    }
                    const stoMatch = op.match(/^STO_?([0-9])$/);
                    if (stoMatch) {
                        if (!this.hasArgs(1)) return abortAndRestore('Stack is empty');
                        const reg = stoMatch[1];
                        this.registers[reg] = this.stack.peek();
                        this.logOperation(`STO ${reg}`, [this.registers[reg]], null);
                        return { success: true, result: this.registers[reg] };
                    }
                    const rclMatch = op.match(/^RCL_?([0-9])$/);
                    if (rclMatch) {
                        const reg = rclMatch[1];
                        if (!this.isValidStackVal(this.registers[reg])) {
                            return abortAndRestore(`Register R${reg} is empty`);
                        }
                        result = this.registers[reg];
                        logName = `RCL ${reg}`; operands = [];
                        break;
                    }
                    const clrRegMatch = op.match(/^CLR_?R([0-9])$/);
                    if (clrRegMatch) {
                        const reg = clrRegMatch[1];
                        delete this.registers[reg];
                        this.logOperation(`CLR R${reg}`, [], null);
                        return { success: true };
                    }
                    return abortAndRestore(`Unknown operation: ${rawOp}`);
                }
            }
        } finally {
            if (this.isHyperbolic && ['SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'SINH', 'COSH', 'TANH', 'ASINH', 'ACOSH', 'ATANH'].includes(op)) {
                this.isHyperbolic = false;
            }
        }

        if (result !== null) {
            if (typeof result === 'bigint') {
                result = this.normalizeStackValue(result);
            } else {
                if (typeof result !== 'number' || Number.isNaN(result)) {
                    return abortAndRestore('Math domain error');
                }
                if (!Number.isFinite(result)) {
                    return abortAndRestore('Numeric overflow');
                }
            }
            this.pushOperand(result);
            this.logOperation(logName, operands, result);
            return { success: true, result, ...extraMeta };
        }

        return { success: true };
    }

    logOperation(operation, operands, result) {
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        this.history.unshift({
            time,
            operation,
            operands: operands.map(o => this.formatNumber(o)),
            rawResult: this.isValidStackVal(result) ? result : null,
            result: result !== null ? this.formatNumber(result) : ''
        });
        if (this.history.length > 500) {
            this.history.pop();
        }
    }

    /**
     * Exact Financial Time Value of Money (TVM) Solver (HP-12C convention)
     * Equation: PV * (1 + r)^n + PMT * (1 + r * s) * ((1 + r)^n - 1) / r + FV = 0
     * where r = iyr / (100 * pyr), s = isBegin ? 1 : 0
     */
    solveTVM({ n = 0, iyr = 0, pv = 0, pmt = 0, fv = 0, pyr = 12, isBegin = false, solveFor }) {
        const P = Number(pyr);
        if (!isFinite(P) || P <= 0) return { success: false, error: 'P/YR must be > 0' };
        const s = isBegin ? 1 : 0;
        const r = Number(iyr) / (100 * P);
        const N = Number(n);
        const PV = Number(pv);
        const PMT = Number(pmt);
        const FV = Number(fv);

        const tvmResidual = (rate) => {
            if (Math.abs(rate) < 1e-12) {
                return PV + PMT * N + FV;
            }
            const g = Math.pow(1 + rate, N);
            return PV * g + PMT * (1 + rate * s) * ((g - 1) / rate) + FV;
        };

        try {
            switch (solveFor) {
                case 'FV': {
                    if (Math.abs(r) < 1e-12) {
                        return { success: true, value: this.cleanFloat(-(PV + PMT * N)) };
                    }
                    const g = Math.pow(1 + r, N);
                    const res = -(PV * g + PMT * (1 + r * s) * ((g - 1) / r));
                    if (!isFinite(res)) return { success: false, error: 'FV overflow' };
                    return { success: true, value: this.cleanFloat(res) };
                }
                case 'PV': {
                    if (Math.abs(r) < 1e-12) {
                        return { success: true, value: this.cleanFloat(-(FV + PMT * N)) };
                    }
                    const g = Math.pow(1 + r, N);
                    const res = -(FV + PMT * (1 + r * s) * ((g - 1) / r)) / g;
                    if (!isFinite(res)) return { success: false, error: 'PV overflow' };
                    return { success: true, value: this.cleanFloat(res) };
                }
                case 'PMT': {
                    if (N === 0) return { success: false, error: 'N cannot be zero' };
                    if (Math.abs(r) < 1e-12) {
                        return { success: true, value: this.cleanFloat(-(PV + FV) / N) };
                    }
                    const g = Math.pow(1 + r, N);
                    const denom = (1 + r * s) * ((g - 1) / r);
                    if (denom === 0 || !isFinite(denom)) return { success: false, error: 'Invalid TVM parameters' };
                    const res = -(PV * g + FV) / denom;
                    if (!isFinite(res)) return { success: false, error: 'PMT overflow' };
                    return { success: true, value: this.cleanFloat(res) };
                }
                case 'N': {
                    if (Math.abs(r) < 1e-12) {
                        if (PMT === 0) return { success: false, error: 'PMT cannot be zero when I/YR = 0' };
                        return { success: true, value: this.cleanFloat(-(PV + FV) / PMT) };
                    }
                    const A = PMT * (1 + r * s);
                    const num = A - FV * r;
                    const den = A + PV * r;
                    if (den === 0 || num / den <= 0) {
                        return { success: false, error: 'No real solution for N (check cashflow signs)' };
                    }
                    const res = Math.log(num / den) / Math.log(1 + r);
                    if (!isFinite(res)) return { success: false, error: 'N overflow' };
                    return { success: true, value: this.cleanFloat(res) };
                }
                case 'IYR': {
                    if (N <= 0) return { success: false, error: 'N must be > 0 to solve I/YR' };
                    // Try safeguarded Newton-Raphson first
                    let guess = (iyr && isFinite(Number(iyr)) && Number(iyr) > -99) ? Number(iyr) / (100 * P) : 0.005;
                    if (guess <= -0.999999) guess = 0.005;
                    let solved = null;

                    for (let i = 0; i < 120; i++) {
                        const f = tvmResidual(guess);
                        if (!isFinite(f)) break;
                        if (Math.abs(f) < 1e-10) {
                            solved = guess;
                            break;
                        }
                        const h = Math.max(1e-8, Math.abs(guess) * 1e-6);
                        const fPlus = tvmResidual(guess + h);
                        const fMinus = tvmResidual(guess - h);
                        const df = (fPlus - fMinus) / (2 * h);
                        if (!isFinite(df) || Math.abs(df) < 1e-15) break;
                        let next = guess - f / df;
                        if (next <= -0.999999 || !isFinite(next)) break;
                        if (Math.abs(next - guess) < 1e-12) {
                            if (Math.abs(tvmResidual(next)) < 1e-6) solved = next;
                            break;
                        }
                        guess = next;
                    }

                    // Bisection fallback across reasonable per-period rates
                    if (solved === null) {
                        const brackets = [
                            [-0.99, -0.0001],
                            [-0.0001, 0.0001],
                            [0.0001, 0.1],
                            [0.1, 1.0],
                            [1.0, 10.0]
                        ];
                        for (const [loInit, hiInit] of brackets) {
                            let lo = loInit;
                            let hi = hiInit;
                            let fLo = tvmResidual(lo);
                            let fHi = tvmResidual(hi);
                            if (isFinite(fLo) && isFinite(fHi) && fLo * fHi <= 0) {
                                for (let iter = 0; iter < 120; iter++) {
                                    const mid = (lo + hi) / 2;
                                    const fMid = tvmResidual(mid);
                                    if (Math.abs(fMid) < 1e-11 || Math.abs(hi - lo) < 1e-13) {
                                        solved = mid;
                                        break;
                                    }
                                    if (fLo * fMid <= 0) {
                                        hi = mid;
                                        fHi = fMid;
                                    } else {
                                        lo = mid;
                                        fLo = fMid;
                                    }
                                }
                                if (solved !== null) break;
                            }
                        }
                    }

                    if (solved === null || !isFinite(solved)) {
                        return { success: false, error: 'No solution for I/YR (check cashflow signs)' };
                    }
                    return { success: true, value: this.cleanFloat(solved * P * 100) };
                }
                default:
                    return { success: false, error: `Unknown TVM target: ${solveFor}` };
            }
        } catch (err) {
            return { success: false, error: err.message || 'TVM solver error' };
        }
    }
}

if (typeof window !== 'undefined') {
    window.RPNCalculatorEngine = RPNCalculatorEngine;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { RPNCalculatorEngine, RPNStack };
}
