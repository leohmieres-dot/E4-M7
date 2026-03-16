require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

const prepararTablas = async () => {
    const client = await pool.connect();
    try {
        await client.query(`
            CREATE TABLE IF NOT EXISTS cuentas (
                id SERIAL PRIMARY KEY,
                titular VARCHAR(100) NOT NULL,
                saldo DECIMAL(10, 2) CHECK (saldo >= 0)
            );

            -- Insertar datos iniciales solo si la tabla está vacía
            INSERT INTO cuentas (titular, saldo) 
            SELECT 'Juan Pérez', 1000.00 WHERE NOT EXISTS (SELECT 1 FROM cuentas WHERE id = 1);
            
            INSERT INTO cuentas (titular, saldo) 
            SELECT 'María López', 500.00 WHERE NOT EXISTS (SELECT 1 FROM cuentas WHERE id = 2);
        `);
        console.log("✅ Tablas verificadas/creadas con éxito.");
    } catch (error) {
        console.error("❌ Error al preparar tablas:", error.message);
    } finally {
        client.release();
    }
};

const realizarTransferencia = async (cuentaOrigenId, cuentaDestinoId, monto) => {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        console.log(`\n💸 Procesando transferencia de $${monto}...`);

        const sqlRestar = "UPDATE cuentas SET saldo = saldo - $1 WHERE id = $2";
        const resRestar = await client.query(sqlRestar, [monto, cuentaOrigenId]);

        if (resRestar.rowCount === 0) throw new Error("La cuenta de origen no existe.");

        const sqlSumar = "UPDATE cuentas SET saldo = saldo + $1 WHERE id = $2";
        const resSumar = await client.query(sqlSumar, [monto, cuentaDestinoId]);

        if (resSumar.rowCount === 0) throw new Error("La cuenta de destino no existe.");

        // CONFIRMACIÓN
        await client.query('COMMIT');
        console.log("✅ COMMIT: La base de datos ha sido actualizada.");

    } catch (error) {
        // EN CASO DE ERROR
        await client.query('ROLLBACK');
        console.error("❌ ROLLBACK: La transacción fue cancelada.");
        console.error("Motivo:", error.message);
    } finally {
        // LIBERACIÓN
        client.release();
    }
};

/**
 * 4. Orquestador de la ejecución
 */
const ejecutarApp = async () => {
    await prepararTablas();

    // Prueba 1: Éxito
    await realizarTransferencia(1, 2, 300);

    // Prueba 2: Fallo por saldo insuficiente (Juan ahora tiene 700, intentamos sacar 1000)
    await realizarTransferencia(1, 2, 1000);

    // Ver resultados finales
    const resultado = await pool.query("SELECT * FROM cuentas ORDER BY id");
    console.log("\n--- ESTADO FINAL DE CUENTAS ---");
    console.table(resultado.rows);

    await pool.end();
};

ejecutarApp();