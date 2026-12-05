from runtime.context import ExecutionContext

class DiagnosticManager:
    def __init__(self, context):
        if not isinstance(context, ExecutionContext):
            raise TypeError("Requires a execution context object to process")
        self.context = context

    def raise_error(self, error_type, details="", **kwargs):
        source = self.context.source
        position = self.context.read()
        if position is None:
            raise RuntimeError("No active source location found")
        error = error_type(details, source, position, **kwargs)
        raise error


