<template>
    <div class="og-dnd-drop-overlay">
        <div class="og-dnd-drop-overlay__center">
            <span class="bi bi-file-image" aria-hidden="true" /><br>
            {{ t('app.dndDropOverlay.addImage') }}
        </div>
        <div class="og-dnd-drop-corner-top-left">
            <svg viewBox="0 0 100 100">
                <path d="M1.5 1.5 L98.5 1.5 L98.5 25 L25 25 L25 98.5 L1.5 98.5 Z"
                    :fill="'white'"
                    :stroke="'#ccc'" stroke-width="3" />
            </svg>
        </div>
        <div class="og-dnd-drop-corner-top-right">
            <svg viewBox="0 0 100 100">
                <path d="M1.5 1.5 L98.5 1.5 L98.5 25 L25 25 L25 98.5 L1.5 98.5 Z"
                    :fill="'white'"
                    :stroke="'#ccc'" stroke-width="3" />
            </svg>
        </div>
        <div class="og-dnd-drop-corner-bottom-left">
            <svg viewBox="0 0 100 100">
                <path d="M1.5 1.5 L98.5 1.5 L98.5 25 L25 25 L25 98.5 L1.5 98.5 Z"
                    :fill="'white'"
                    :stroke="'#ccc'" stroke-width="3" />
            </svg>
        </div>
        <div class="og-dnd-drop-corner-bottom-right">
            <svg viewBox="0 0 100 100">
                <path d="M1.5 1.5 L98.5 1.5 L98.5 25 L25 25 L25 98.5 L1.5 98.5 Z"
                    :fill="'white'"
                    :stroke="'#ccc'" stroke-width="3" />
            </svg>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/i18n';

const { t } = useI18n();

</script>
