package io.github.gabrieldlara22.cabeceira;

import android.Manifest;
import android.content.ContentResolver;
import android.content.pm.PackageManager;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.content.FileProvider;
import androidx.core.content.IntentCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Ponte da Cabeceira com o Android: "Abrir com", salvar, compartilhar, tela acesa, tela cheia e cor das barras. */
@CapacitorPlugin(name = "Cabeceira")
public class CabeceiraPlugin extends Plugin {

    private JSObject pendente;
    static volatile CabeceiraPlugin instancia;
    static volatile boolean volumeVira = false;

    @Override
    public void load() {
        instancia = this;
        trataIntent(getActivity().getIntent());
    }

    /* ---------- botões de volume viram a página ---------- */

    @PluginMethod
    public void teclasVolume(PluginCall call) {
        volumeVira = Boolean.TRUE.equals(call.getBoolean("ligado", false));
        call.resolve();
    }

    void teclaVolume(int dir) {
        JSObject r = new JSObject();
        r.put("dir", dir);
        notifyListeners("volume", r);
    }

    /* ---------- voz com a tela apagada (serviço + notificação de player) ---------- */

    private boolean pediuNotif = false;

    @PluginMethod
    public void vozServico(PluginCall call) {
        final boolean ligado = Boolean.TRUE.equals(call.getBoolean("ligado", false));
        final String titulo = call.getString("titulo", "Cabeceira");
        final String sub = call.getString("sub", "");
        final boolean tocando = Boolean.TRUE.equals(call.getBoolean("tocando", true));
        try {
            if (ligado) {
                // Android 13+: o player na notificação precisa de permissão (sem ela a voz segue, só não aparece o player)
                if (Build.VERSION.SDK_INT >= 33 && !pediuNotif && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    pediuNotif = true;
                    ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7311);
                }
                VozService.liga(getContext(), titulo, sub, tocando);
            } else VozService.desliga(getContext());
            call.resolve();
        } catch (Exception e) {
            Logger.error("Cabeceira", "Serviço de voz", e);
            call.reject(e.getMessage() == null ? "erro no serviço de voz" : e.getMessage());
        }
    }

    /* ---------- voz natural (MotorVoz) ---------- */

    private final ExecutorService filaVoz = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void motorVoz(PluginCall call) {
        filaVoz.execute(() -> {
            try {
                JSArray ids = call.getArray("ids"), estilo = call.getArray("estilo");
                JSObject r = new JSObject();
                if (ids == null || estilo == null) {
                    MotorVoz.abre(getContext());
                    call.resolve(r);
                    return;
                }
                long[] a = new long[ids.length()];
                for (int i = 0; i < a.length; i++) a[i] = ids.getLong(i);
                float[] e = new float[estilo.length()];
                for (int i = 0; i < e.length; i++) e[i] = (float) estilo.getDouble(i);
                MotorVoz.Som s = MotorVoz.fala(getContext(), a, e, call.getDouble("vel", 1.0).floatValue());
                JSArray dur = new JSArray();
                for (float d : s.dur) dur.put((double) d);
                r.put("pcm", s.pcm);
                r.put("dur", dur);
                call.resolve(r);
            } catch (Throwable e) { // inclui falta de memória e biblioteca que não carregou
                Logger.error("Cabeceira", "Voz natural", e);
                call.reject(e.getMessage() == null ? "erro na voz natural" : e.getMessage());
            }
        });
    }

    void controleVoz(String acao) {
        JSObject r = new JSObject();
        r.put("acao", acao);
        notifyListeners("vozControle", r);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        trataIntent(intent);
    }

    /* ---------- "Abrir com Cabeceira" ---------- */

    private void trataIntent(Intent intent) {
        if (intent == null) return;
        String acao = intent.getAction();
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(acao)) uri = intent.getData();
        else if (Intent.ACTION_SEND.equals(acao)) uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        if (uri == null) return;
        intent.setAction(Intent.ACTION_MAIN); // não abre de novo ao recriar a tela
        final Uri u = uri;
        final String tipo = intent.getType();
        new Thread(() -> {
            try {
                JSObject r = copiaParaCache(u, tipo);
                if (hasListeners("arquivo")) notifyListeners("arquivo", r);
                else pendente = r;
            } catch (Exception e) {
                Logger.error("Cabeceira", "Não consegui abrir o arquivo recebido", e);
            }
        }).start();
    }

    private JSObject copiaParaCache(Uri uri, String tipo) throws IOException {
        ContentResolver cr = getContext().getContentResolver();
        String nome = null;
        if ("content".equals(uri.getScheme())) {
            try (Cursor c = cr.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) nome = c.getString(0);
            } catch (Exception ignorado) {}
        }
        if (nome == null) nome = uri.getLastPathSegment();
        if (nome == null || nome.isEmpty()) nome = "livro";
        nome = nome.replaceAll("[\\\\/:*?\"<>|]", "_");
        String mime = cr.getType(uri);
        if (mime == null) mime = tipo;

        File pasta = new File(getContext().getCacheDir(), "abrir");
        if (pasta.exists()) {
            File[] velhos = pasta.listFiles();
            if (velhos != null) for (File f : velhos) f.delete();
        } else pasta.mkdirs();
        File destino = new File(pasta, nome);
        try (InputStream in = cr.openInputStream(uri); OutputStream out = new FileOutputStream(destino)) {
            if (in == null) throw new IOException("arquivo vazio");
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        }
        JSObject r = new JSObject();
        r.put("caminho", destino.getAbsolutePath());
        r.put("nome", nome);
        r.put("mime", mime == null ? "" : mime);
        return r;
    }

    @PluginMethod
    public void arquivoPendente(PluginCall call) {
        JSObject r = pendente != null ? pendente : new JSObject();
        pendente = null;
        call.resolve(r);
    }

    /* ---------- salvar e compartilhar ---------- */

    @PluginMethod
    public void salvar(PluginCall call) {
        final String nome = call.getString("nome", "arquivo");
        final String mime = call.getString("mime", "application/octet-stream");
        final String dados = call.getString("dados", "");
        new Thread(() -> {
            try {
                byte[] b = Base64.decode(dados, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, nome);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Cabeceira");
                    ContentResolver cr = getContext().getContentResolver();
                    Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) throw new IOException("sem acesso à pasta Downloads");
                    try (OutputStream o = cr.openOutputStream(u)) {
                        if (o == null) throw new IOException("sem acesso à pasta Downloads");
                        o.write(b);
                    }
                    JSObject r = new JSObject();
                    r.put("onde", "Downloads/Cabeceira");
                    call.resolve(r);
                } else {
                    // Android 8 e 9: salvar na pasta pública pede permissão; abre o "compartilhar" (dá para escolher "Salvar")
                    compartilhaBytes(b, nome, mime, "");
                    JSObject r = new JSObject();
                    r.put("onde", "compartilhar");
                    call.resolve(r);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "erro ao salvar" : e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void compartilhar(PluginCall call) {
        final String nome = call.getString("nome", "arquivo");
        final String mime = call.getString("mime", "application/octet-stream");
        final String dados = call.getString("dados", "");
        final String texto = call.getString("texto", "");
        new Thread(() -> {
            try {
                compartilhaBytes(Base64.decode(dados, Base64.DEFAULT), nome, mime, texto);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "erro ao compartilhar" : e.getMessage());
            }
        }).start();
    }

    private void compartilhaBytes(byte[] b, String nome, String mime, String texto) throws IOException {
        File pasta = new File(getContext().getCacheDir(), "compartilhar");
        pasta.mkdirs();
        File f = new File(pasta, nome);
        try (FileOutputStream o = new FileOutputStream(f)) {
            o.write(b);
        }
        Uri u = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_STREAM, u);
        if (texto != null && !texto.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, texto);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent escolha = Intent.createChooser(i, null);
        getActivity().runOnUiThread(() -> getActivity().startActivity(escolha));
    }

    /* ---------- tela ---------- */

    @PluginMethod
    public void telaAcesa(PluginCall call) {
        final boolean ligada = Boolean.TRUE.equals(call.getBoolean("ligada", true));
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            if (ligada) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void imersivo(PluginCall call) {
        final boolean ligado = Boolean.TRUE.equals(call.getBoolean("ligado", false));
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
            if (ligado) {
                c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsetsCompat.Type.systemBars());
            } else {
                c.show(WindowInsetsCompat.Type.systemBars());
            }
            JSObject r = new JSObject();
            r.put("ligado", ligado);
            call.resolve(r);
        });
    }

    /** Pinta a área atrás da barra de status e de navegação com a cor do tema de leitura. */
    @PluginMethod
    public void corBarras(PluginCall call) {
        final String cor = call.getString("cor", "#f4efe6");
        final boolean escuro = Boolean.TRUE.equals(call.getBoolean("escuro", false));
        getActivity().runOnUiThread(() -> {
            try {
                Window w = getActivity().getWindow();
                w.getDecorView().setBackgroundColor(Color.parseColor(cor));
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
                c.setAppearanceLightStatusBars(!escuro);
                c.setAppearanceLightNavigationBars(!escuro);
                call.resolve();
            } catch (Exception e) {
                call.reject("cor inválida");
            }
        });
    }
}
