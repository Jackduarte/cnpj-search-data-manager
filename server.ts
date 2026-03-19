import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
import { parse } from "csv-parse";
import fs from "fs";
import { initializeApp } from 'firebase/app';
import { getDataConnect, executeMutation, mutationRef } from '@firebase/data-connect';
// @ts-ignore
import firebaseConfig from './firebase-applet-config.json';

// Initialize Firebase for Server-side
const firebaseApp = initializeApp(firebaseConfig);
const dc = getDataConnect(firebaseApp, {
  service: 'gen-lang-client-0927009051-service',
  location: 'us-east4',
  connector: 'default',
});

async function startServer() {
  console.log("Starting server on port 3000...");
  const app = express();
  const PORT = 3000;
  const upload = multer({ dest: 'uploads/' });

  app.use(express.json());

  // API Health
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Server-side Import Route
  app.post("/api/import", upload.single('file'), async (req: any, res) => {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const filePath = req.file.path;
    const filename = req.file.originalname;
    let totalProcessed = 0;

    // Mapping logic (Updated to camelCase for Data Connect)
    const columns: Record<string, string[][]> = {
      cnpj: [['cnpj']],
      inscricaoEstadual: [['inscricao', 'estadual'], ['ie']],
      nomeEmpresarial: [['nome', 'empresarial'], ['razao', 'social'], ['nome', 'razao']],
      nomeFantasia: [['fantasia']],
      naturezaJuridica: [['natureza', 'juridica']],
      tipoLogradouro: [['tipo', 'logradouro']],
      nomeLogradouro: [['nome', 'logradouro'], ['endereco'], ['rua'], ['avenida']],
      numeroLogradouro: [['numero']],
      complementoLogradouro: [['complemento']],
      cep: [['cep']],
      bairro: [['bairro']],
      municipio: [['municipio'], ['cidade']],
      uf: [['uf'], ['estado']],
      situacaoCadastral: [['situacao', 'cadastral']],
      dataSituacaoCadastral: [['data', 'situacao']],
      ocorrenciaFiscal: [['ocorrencia', 'fiscal']],
      regimeApuracao: [['regime', 'apuracao']],
      atividadeEconomica: [['atividade', 'economica'], ['cnae']]
    };

    res.json({ message: "Import started in background", filename });

    // Process in background
    const parser = fs.createReadStream(filePath).pipe(parse({
      columns: true,
      skip_empty_lines: true,
      trim: true,
      delimiter: [',', ';', '\t', '|']
    }));

    try {
      for await (const record of parser) {
        const mappedRecord: any = {};
        const recordKeys = Object.keys(record);
        
        for (const [dbCol, keywordGroups] of Object.entries(columns)) {
          const foundKey = recordKeys.find(key => {
            const lowerKey = key.toLowerCase();
            return keywordGroups.some(group => 
              group.every(kw => lowerKey.includes(kw))
            );
          });
          mappedRecord[dbCol] = foundKey ? record[foundKey] : null;
        }

        if (mappedRecord.cnpj && mappedRecord.nomeEmpresarial) {
          mappedRecord.cnpj = String(mappedRecord.cnpj).replace(/\D/g, '');
          if (mappedRecord.cnpj) {
            try {
              // Upsert company in Data Connect
              const ref = mutationRef(dc, 'UpsertCompany', { data: mappedRecord });
              await executeMutation(ref);
              totalProcessed++;
              if (totalProcessed % 100 === 0) {
                console.log(`Processed ${totalProcessed} records...`);
              }
            } catch (mutationErr: any) {
              console.error(`Error upserting CNPJ ${mappedRecord.cnpj}:`, mutationErr?.message || mutationErr);
            }
          }
        }
      }

      // Final log (History)
      try {
        const ref = mutationRef(dc, 'CreateImportHistory', {
          status: 'Concluído',
          count: totalProcessed,
          filename: filename,
          error: null
        });
        await executeMutation(ref);
      } catch (histErr) {
        console.error("Error saving import history:", histErr);
      }
      
      console.log(`Import finished: ${totalProcessed} records.`);
    } catch (err: any) {
      console.error("Import error:", err);
      try {
        const ref = mutationRef(dc, 'CreateImportHistory', {
          status: 'Erro',
          count: totalProcessed,
          filename: filename,
          error: err.message
        });
        await executeMutation(ref);
      } catch (histErr) {
        console.error("Error saving error history:", histErr);
      }
    } finally {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath); // Clean up
      }
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
