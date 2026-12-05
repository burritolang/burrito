from diagnostics.errors import UndefinedIdentifierError, DivisionByZeroError, NotCallableError, ArgumentCountError
from runtime.operators import compare
from stdlib.registry import get_functions
from runtime.environment import Environment
from runtime.native import NativeFunction
from runtime.overload import OverloadGroup
from runtime.context import ExecutionContext
from diagnostics.manager import DiagnosticManager
from runtime.values import _prepare_value
from runtime.values import _prepare_arithmetic_result

COMPARISON_OPERATORS = {
    "EQUAL",
    "NOT_EQUAL",
    "LESS",
    "LESS_EQUAL",
    "GREATER",
    "GREATER_EQUAL"
}

def position(node):
    if not node[0] == "CALL":
        current_position = node[-1]
        if isinstance(current_position, int):
            return current_position
        else:
            raise TypeError("A non-integer position value detected")
    else:
        return position(node[1])

def evaluator(node, environment, context, manager):
    current_position = position(node)
    context.push(current_position)
    try:
        return _evaluate_node(node, environment, context, manager)
    finally:
        context.pop()

def _evaluate_node(node, environment, context, manager):
    # check for the node type
    if node[0] == "INTEGER":
        return node[1]

    if node[0] == "IDENTIFIER":
        if environment.contains(node[1]):
            return environment.get(node[1])
        else:
            manager.raise_error(UndefinedIdentifierError, node[1])

    if node[0] == "ASSIGN":
        value = evaluator(node[2], environment, context, manager)
        environment.define(node[1], value)

    if node[0] == "IF":
        condition = evaluator(node[1], environment, context, manager)
        condition = _prepare_value(condition)

        if condition:
            for statement in node[2]:
                evaluator(statement, environment, context, manager)
        else:
            for statement in node[3]:
                evaluator(statement, environment, context, manager)
        return None

    if node[0] == "FOR":
        target = node[1]
        iterable = evaluator(node[2], environment, context, manager)
        body = node[3]

        for element in iterable:
            environment.define(target, element)
            for statement in body:
                evaluator(statement, environment, context, manager)

        return None

    if node[0] in ("ADD", "SUBTRACT", "MULTIPLY", "DIVIDE"):
        left = evaluator(node[1], environment, context, manager)
        left = _prepare_value(left)
        right = evaluator(node[2], environment, context, manager)
        right = _prepare_value(right)

        match node[0]:
            case "ADD":
                result = left + right
                return _prepare_arithmetic_result(result)
            case "SUBTRACT":
                return left - right
            case "MULTIPLY":
                result = left * right
                return _prepare_arithmetic_result(result)
            case "DIVIDE":
                if right == 0:
                    manager.raise_error(DivisionByZeroError)
                return left / right

    if node[0] in COMPARISON_OPERATORS:
        left = evaluator(node[1], environment, context, manager)
        left = _prepare_value(left)
        right = evaluator(node[2], environment, context, manager)
        right = _prepare_value(right)

        match node[0]:
            case "EQUAL":
                return compare(left, "==", right)
            case "NOT_EQUAL":
                return compare(left, "!=", right)
            case "LESS":
                return compare(left, "<", right)
            case "LESS_EQUAL":
                return compare(left, "<=", right)
            case "GREATER":
                return compare(left, ">", right)
            case "GREATER_EQUAL":
                return compare(left, ">=", right)

    if node[0] == "STRING":
        return node[1]

    if node[0] == "BOOLEAN":
        return node[1]

    if node[0] == "LIST":
        elements = []
        for element in node[1]:
            result = evaluator(element, environment, context, manager)
            elements.append(_prepare_value(result))
        return elements

    if node[0] == "CALL":
        function = evaluator(node[1], environment, context, manager)
        result = []

        for argument in node[2]:
            result.append(evaluator(argument, environment, context, manager))

        if not callable(getattr(function, "invoke", None)):
            if node[1][0] == "IDENTIFIER":
                raise NotCallableError(node[1][1], context.source, node[1][2])
            else:
                manager.raise_error(NotCallableError, "<expression>")

        return function.invoke(result, manager)

def evaluate_program(tree, source, path):
    environment = Environment()
    context = ExecutionContext(source, path)
    manager = DiagnosticManager(context)

    ordinary, overloaded = get_functions()
    for name, value in ordinary.items():
        instance = NativeFunction(name, value)
        environment.define(name, instance)
    for name, value in overloaded.items():
        instance = OverloadGroup(name, value)
        environment.define(name, instance)

    for node in tree:
        evaluator(node, environment, context, manager)
    return environment