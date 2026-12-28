package io.github.gabrieldlara22.cabeceira;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import android.content.Context;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Voz natural (Kokoro): recebe os sons da frase, já separados pela página, e devolve o áudio. */
final class MotorVoz {

    static final class Som {
        String pcm;
        float[] dur;
    }

    private static final String MODELO = "public/voz/model_quantized.onnx";
    private static final String DURACOES = "/encoder/Clip_output_0";
    private static OrtSession sessao;

    private MotorVoz() {}

    private static byte[] campo(int n, byte[] b) {
        byte[] r = new byte[b.length + 2];
        r[0] = (byte) ((n << 3) | 2);
        r[1] = (byte) b.length; // todos têm menos de 128 bytes
        System.arraycopy(b, 0, r, 2, b.length);
        return r;
    }

    private static byte[] junta(byte[] a, byte[] b) {
        byte[] r = new byte[a.length + b.length];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }

    /** Copia o modelo do APK para a pasta do app, já pedindo a duração de cada som (explicado em voz-natural.js). */
    private static File modelo(Context c) throws IOException {
        long versao;
        try {
            versao = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).lastUpdateTime;
        } catch (Exception e) {
            versao = 0;
        }
        File pasta = new File(c.getNoBackupFilesDir(), "voz");
        File f = new File(pasta, versao + ".onnx");
        if (f.exists()) return f;
        File[] velhos = pasta.listFiles();
        if (velhos != null) for (File v : velhos) v.delete(); // cópia da versão anterior do app
        pasta.mkdirs();
        File tmp = new File(pasta, "copiando");
        try (InputStream in = c.getAssets().open(MODELO); OutputStream out = new FileOutputStream(tmp)) {
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            byte[] nome = campo(1, DURACOES.getBytes(StandardCharsets.US_ASCII));
            out.write(campo(7, campo(12, junta(nome, campo(2, campo(1, new byte[] { 8, 1 }))))));
        }
        if (!tmp.renameTo(f)) throw new IOException("sem espaço para a voz");
        return f;
    }

    static synchronized void abre(Context c) throws Exception {
        if (sessao != null) return;
        try (OrtSession.SessionOptions op = new OrtSession.SessionOptions()) {
            op.setIntraOpNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
            op.setInterOpNumThreads(1);
            sessao = OrtEnvironment.getEnvironment().createSession(modelo(c).getAbsolutePath(), op);
        }
    }

    static synchronized Som fala(Context c, long[] ids, float[] estilo, float vel) throws Exception {
        abre(c);
        OrtEnvironment env = OrtEnvironment.getEnvironment();
        try (
            OnnxTensor a = OnnxTensor.createTensor(env, new long[][] { ids });
            OnnxTensor b = OnnxTensor.createTensor(env, new float[][] { estilo });
            OnnxTensor v = OnnxTensor.createTensor(env, new float[] { vel })
        ) {
            Map<String, OnnxTensor> in = new HashMap<>();
            in.put("input_ids", a);
            in.put("style", b);
            in.put("speed", v);
            try (OrtSession.Result r = sessao.run(in)) {
                FloatBuffer onda = ((OnnxTensor) r.get("waveform").get()).getFloatBuffer();
                FloatBuffer dur = ((OnnxTensor) r.get(DURACOES).get()).getFloatBuffer();
                ByteBuffer pcm = ByteBuffer.allocate(onda.remaining() * 2).order(ByteOrder.LITTLE_ENDIAN);
                while (onda.hasRemaining()) pcm.putShort((short) Math.round(Math.max(-1f, Math.min(1f, onda.get())) * 32767f));
                Som s = new Som();
                s.pcm = Base64.encodeToString(pcm.array(), Base64.NO_WRAP);
                s.dur = new float[dur.remaining()];
                dur.get(s.dur);
                return s;
            }
        }
    }
}
