package com.opengraphica.app;
import com.opengraphica.plugins.capacitorstylus.StylusPlugin;
import com.opengraphica.plugins.capacitormediascanner.MediaScannerPlugin;

import android.os.Bundle;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;

import android.view.MotionEvent;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MediaScannerPlugin.class);
        registerPlugin(StylusPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        StylusPlugin.observeMotionEvent(event);
        return super.dispatchGenericMotionEvent(event);
    }
}
