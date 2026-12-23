package io.github.gabrieldlara22.cabeceira;

import android.os.Bundle;
import android.view.KeyEvent;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CabeceiraPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** Com um livro aberto (e a opção ligada), os botões de volume viram a página em vez de mudar o som. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent ev) {
        int k = ev.getKeyCode();
        CabeceiraPlugin p = CabeceiraPlugin.instancia;
        if ((k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_UP) && CabeceiraPlugin.volumeVira && p != null) {
            if (ev.getAction() == KeyEvent.ACTION_DOWN) p.teclaVolume(k == KeyEvent.KEYCODE_VOLUME_DOWN ? 1 : -1);
            return true;
        }
        return super.dispatchKeyEvent(ev);
    }
}
