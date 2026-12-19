<script setup>
import RouteStage from '@/components/RouteStage.vue'

// 根组件：只在换布局时转场（scope="layout"）；布局内部的换页转场由各布局里的 RouteStage 负责
</script>

<template>
  <RouteStage scope="layout" />
</template>
