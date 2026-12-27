/**
 * Document Processing Pipeline (OOP Chain of Responsibility Pattern).
 *
 * Each step receives a shared mutable `context`, performs one cohesive job,
 * emits a real-time SSE stage event, and hands off to the next step.
 */
class PipelineStep {
  constructor(name) {
    this.name = name;
  }

  // eslint-disable-next-line no-unused-vars
  async execute(context) {
    throw new Error(`PipelineStep "${this.name}" must implement execute(context)`);
  }
}

class DocumentPipeline {
  constructor(steps = []) {
    this.steps = steps;
  }

  addStep(step) {
    this.steps.push(step);
    return this;
  }

  async run(initialContext, onStage) {
    const context = { ...initialContext, timings: {} };
    for (const step of this.steps) {
      const start = Date.now();
      if (typeof onStage === 'function') {
        await onStage(step.name, 'started', context);
      }
      await step.execute(context);
      context.timings[step.name] = Date.now() - start;
      if (typeof onStage === 'function') {
        await onStage(step.name, 'completed', context);
      }
    }
    return context;
  }
}

module.exports = { PipelineStep, DocumentPipeline };
