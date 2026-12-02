package com.vocab.sprint;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** 桌宠是自己写的桥，不进 npm，只能在插件装好之前手动注册 */
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
