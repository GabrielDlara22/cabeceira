package io.github.gabrieldlara22.cabeceira;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Mantém a leitura em voz alta viva com a tela apagada: serviço em primeiro plano do tipo
 * "tocando mídia", com notificação de player (pausar, continuar, próxima frase, parar),
 * controles na tela de bloqueio e nos fones Bluetooth.
 */
public class VozService extends Service {

    static final String CANAL = "voz";
    static final int ID = 7310;
    static volatile VozService instancia;

    private MediaSession sessao;
    private PowerManager.WakeLock trava;
    private String titulo = "Cabeceira", sub = "";
    private boolean tocando = true;

    static void liga(Context ctx, String titulo, String sub, boolean tocando) {
        VozService s = instancia;
        if (s != null) { s.atualiza(titulo, sub, tocando); return; }
        Intent i = new Intent(ctx, VozService.class);
        i.putExtra("titulo", titulo);
        i.putExtra("sub", sub);
        i.putExtra("tocando", tocando);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
    }

    static void desliga(Context ctx) {
        ctx.stopService(new Intent(ctx, VozService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel c = new NotificationChannel(CANAL, "Leitura em voz alta", NotificationManager.IMPORTANCE_LOW);
            c.setDescription("Controles enquanto a Cabeceira lê o livro para você");
            c.setShowBadge(false);
            nm.createNotificationChannel(c);
        }
        sessao = new MediaSession(this, "Cabeceira");
        sessao.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { manda("tocar"); }
            @Override public void onPause() { manda("pausar"); }
            @Override public void onStop() { manda("parar"); }
            @Override public void onSkipToNext() { manda("proxima"); }
            @Override public void onSkipToPrevious() { manda("anterior"); }
        });
        sessao.setActive(true);
        PowerManager pm = getSystemService(PowerManager.class);
        trava = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Cabeceira:voz");
        trava.setReferenceCounted(false);
        instancia = this;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String acao = intent.getStringExtra("acao");
            if (acao != null) { manda(acao); return START_NOT_STICKY; }
            if (intent.hasExtra("titulo")) {
                titulo = intent.getStringExtra("titulo");
                sub = intent.getStringExtra("sub");
                tocando = intent.getBooleanExtra("tocando", true);
            }
        }
        Notification n = monta();
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID, n);
        aplicaTrava();
        return START_NOT_STICKY;
    }

    void atualiza(String t, String s, boolean toc) {
        titulo = t; sub = s; tocando = toc;
        getSystemService(NotificationManager.class).notify(ID, monta());
        aplicaTrava();
    }

    private void aplicaTrava() {
        // CPU acordada só enquanto está lendo (a voz natural é calculada no aparelho)
        if (tocando) trava.acquire(3 * 60 * 60 * 1000L);
        else if (trava.isHeld()) trava.release();
    }

    private void manda(String acao) {
        CabeceiraPlugin p = CabeceiraPlugin.instancia;
        if (p != null) p.controleVoz(acao);
        if ("parar".equals(acao)) stopSelf();
    }

    private PendingIntent pi(String acao, int cod) {
        Intent i = new Intent(this, VozService.class).putExtra("acao", acao);
        return PendingIntent.getService(this, cod, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification monta() {
        sessao.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, titulo)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, sub)
            .build());
        sessao.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
            .setState(tocando ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());

        Intent abre = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent abrePi = PendingIntent.getActivity(this, 0, abre, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CANAL) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_voz)
            .setContentTitle(titulo)
            .setContentText(sub)
            .setContentIntent(abrePi)
            .setDeleteIntent(pi("parar", 4))
            .setOngoing(tocando)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_voz_anterior), "Frase anterior", pi("anterior", 1)).build())
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, tocando ? R.drawable.ic_voz_pausa : R.drawable.ic_voz_play), tocando ? "Pausar" : "Continuar", pi(tocando ? "pausar" : "tocar", 2)).build())
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_voz_proxima), "Próxima frase", pi("proxima", 3)).build())
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_voz_parar), "Parar", pi("parar", 5)).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(sessao.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    @Override
    public void onDestroy() {
        instancia = null;
        if (trava != null && trava.isHeld()) trava.release();
        if (sessao != null) { sessao.setActive(false); sessao.release(); }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
