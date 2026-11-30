<template>
    <el-form
        ref="form"
        v-loading="loading"
        action="javascript:void(0)"
        label-position="left"
        :model="formData"
        :rules="formValidationRules"
        novalidate="novalidate"
        hide-required-asterisk
        @submit="onExport">
        <el-alert
            v-if="favoriteColors.length === 0"
            type="warning"
            :title="t('module.fileExportPalette.noColors')"
            show-icon
            :closable="false"
            class="mb-4!">
        </el-alert>
        <template v-else>
            <el-form-item-group>
                <el-form-item :label="t('module.fileExportPalette.fileName')" prop="fileName">
                    <el-input v-model="formData.fileName" clearable></el-input>
                </el-form-item>
                <el-form-item :label="t('module.fileExportPalette.fileType')" prop="fileType" >
                    <el-select v-model="formData.fileType">
                        <el-option
                            v-for="option in fileTypeOptions"
                            :key="option.value"
                            :label="option.label"
                            :value="option.value">
                        </el-option>
                    </el-select>
                </el-form-item>
            </el-form-item-group>
            <el-alert
                v-if="formData.fileType === 'swatches'"
                type="warning"
                :title="t('module.fileExportPalette.warning.procreateLimitedSwatches')"
                show-icon
                :closable="false"
                class="my-4!">
            </el-alert>
        </template>
        <div v-if="favoriteColors.length > 0" class="text-right">
            <el-button @click="onCancel">{{ t('button.cancel') }}</el-button>
            <el-button type="primary" native-type="submit">{{ t('button.export') }}</el-button>
        </div>
    </el-form>
</template>
<script lang="ts">
export default {
    inheritAttrs: false,
};
</script>
<script setup lang="ts">
import { ref, reactive } from 'vue';
import { Rules } from 'async-validator';
import { useI18n } from '@/i18n';

import ElAlert from 'element-plus/lib/components/alert/index';
import ElButton from 'element-plus/lib/components/button/index';
import ElForm, { ElFormItem } from 'element-plus/lib/components/form/index';
import ElFormItemGroup from '@/ui/el/el-form-item-group.vue';
import ElInput from 'element-plus/lib/components/input/index';
import ElLoading from 'element-plus/lib/components/loading/index';
import ElSelect, { ElOption } from 'element-plus/lib/components/select/index';

import preferencesStore from '@/store/preferences';
import { favoriteColors } from '@/tools/store/draw-color-picker-state';

import { save } from '@/modules/file/export';

import { notifyInjector, unexpectedErrorMessage, validationSubmissionErrorMessage } from '@/lib/notify';
import { knownFileExtensions } from '@/lib/regex';

const { t } = useI18n();
const vLoading = ElLoading.directive;

const emit = defineEmits([
    'update:title',
    'close'
]);

emit('update:title', 'module.fileExportPalette.title');

const $notify = notifyInjector('$notify');
const form = ref<typeof ElForm>();
const loading = ref<boolean>(false);

const fileTypeOptions = [
    { value: 'act', label: t('module.fileExportPalette.fileTypeOption.act') },
    { value: 'ase', label: t('module.fileExportPalette.fileTypeOption.ase') },
    // { value: 'afpalette', label: t('module.fileExportPalette.fileTypeOption.afpalette') },
    { value: 'dtgc', label: t('module.fileExportPalette.fileTypeOption.dtgc') },
    // { value: 'cps', label: t('module.fileExportPalette.fileTypeOption.cps') },
    // { value: 'cxf', label: t('module.fileExportPalette.fileTypeOption.cxf') },
    { value: 'gpl', label: t('module.fileExportPalette.fileTypeOption.gpl') },
    { value: 'kpl', label: t('module.fileExportPalette.fileTypeOption.kpl') },
    { value: 'aco', label: t('module.fileExportPalette.fileTypeOption.aco') },
    { value: 'swatches', label: t('module.fileExportPalette.fileTypeOption.swatches') },
];

const formData = reactive({
    fileName: '',
    fileType: preferencesStore.get('exportPaletteDefaultFileType'),
});
const formValidationRules: Rules = {};

function onCancel() {
    emit('close');
}

async function onExport() {
    if (!form.value) {
        return;
    }
    try {
        await form.value.validate();
        loading.value = true;
        try {
            let blob: Blob | null = null;
            switch (formData.fileType) {
                case 'aco': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/aco-save');
                    blob = await exportPaletteFile();
                    break;
                }
                case 'act': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/act-save');
                    blob = await exportPaletteFile();
                    break;
                }
                case 'ase': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/ase-save');
                    blob = await exportPaletteFile();
                    break;
                }
                case 'dtgc': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/dtgc-json-save');
                    blob = await exportPaletteFile();
                    break;
                }
                case 'gpl': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/gpl-save');
                    blob = await exportPaletteFile();
                    break;
                }
                case 'kpl': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/kpl-save');
                    blob = await exportPaletteFile();
                    break;
                }
                case 'swatches': {
                    const { exportPaletteFile } = await import('@/modules/file/formats/swatches-save');
                    blob = await exportPaletteFile();
                    break;
                }
            }
            if (!blob) {
                throw new Error('Invalid file type.');
            }
            let extension: string = formData.fileType;
            if (extension === 'dtgc') {
                extension = 'tokens.json';
            }
            preferencesStore.set('exportPaletteDefaultFileType', formData.fileType);
            const fileName = formData.fileName.replace(knownFileExtensions, '');
            await save(blob, (fileName ? fileName : 'opengraphica-palette') + '.' + extension);
        } catch (error) {
            console.warn('[src/ui/module/module-file-export-palette.vue]', error);
            $notify({
                type: 'error',
                dangerouslyUseHTMLString: true,
                message: unexpectedErrorMessage
            });
        }
        emit('close');
        loading.value = false;
    } catch (error) {
        $notify({
            type: 'error',
            dangerouslyUseHTMLString: true,
            message: validationSubmissionErrorMessage
        });
    }
}
</script>
